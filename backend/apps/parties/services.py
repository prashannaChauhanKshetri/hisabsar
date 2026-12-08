"""Customers and their credit (2D): every write, each in one transaction.

Locks are taken in the order bill → customer, everywhere, so a payment received while a bill of
the same customer is saved waits instead of deadlocking.
"""

import re
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.core.locks import hold_drawer
from apps.core.problems import ProblemError
from apps.tenancy.models import Register, Tenant

from .models import Customer, CustomerAlias, CustomerLedgerEntry, CustomerPayment, PaymentMethod

CUSTOMER_FIELDS = frozenset({"name", "phone", "address", "note", "is_active"})
MAX_PAYMENT_NPR = 100_000_000  # NPR 10 crore: a typo, not a payment
_PHONE_SEPARATORS = re.compile(r"[\s\-().]")


def _invalid(title: str, code: str = "validation_error") -> ProblemError:
    return ProblemError(status_code=400, code=code, title=title)


def normalise_phone(raw: str) -> str:
    """Digits only, without Nepal's +977: "+977 985-8021234" → "9858021234". A mobile has ten
    digits, a landline with its area code seven to nine."""
    digits = _PHONE_SEPARATORS.sub("", raw.strip())
    if digits.startswith("+977"):
        digits = digits[4:]
    elif digits.startswith("00977"):
        digits = digits[5:]
    if not digits.isdigit() or not 7 <= len(digits) <= 10:
        raise _invalid("A phone number has 7 to 10 digits", "phone_invalid")
    return digits


# --- Customers ---


def find_customer(tenant: Tenant, customer_id: Any) -> Customer | None:
    """By its id, or by an id a counter made for the same phone number (CustomerAlias)."""
    customer: Customer | None = Customer.objects.for_tenant(tenant).filter(pk=customer_id).first()
    if customer is None:
        alias: CustomerAlias | None = (
            CustomerAlias.objects.for_tenant(tenant)
            .select_related("customer")
            .filter(pk=customer_id)
            .first()
        )
        customer = alias.customer if alias is not None else None
    return customer


def _phone_owner(tenant: Tenant, phone: str, but: Customer | None = None) -> Customer | None:
    found = Customer.objects.for_tenant(tenant).filter(phone=phone)
    if but is not None:
        found = found.exclude(pk=but.pk)
    customer: Customer | None = found.first()
    return customer


@transaction.atomic
def create_customer(
    *, tenant: Tenant, user: User, fields: dict[str, Any], customer_id: UUID | None = None
) -> Customer:
    """`fields`: name and phone (required), address, note. A phone belongs to one customer.

    `customer_id` is set by a counter that made the customer while offline. Sending it again
    returns the same customer. If another counter has meanwhile added the same phone, the id
    becomes another name for that customer, so the bills naming it reach the right person.
    """
    assert set(fields) <= CUSTOMER_FIELDS, fields  # noqa: S101 (the serializer passes known fields)
    if customer_id is not None:
        found = find_customer(tenant, customer_id)
        if found is not None:
            return found
    name = fields.get("name", "").strip()
    if not name:
        raise _invalid("A name is required")
    phone = normalise_phone(fields.get("phone", ""))
    owner = _phone_owner(tenant, phone)
    if owner is not None:
        if customer_id is None:
            raise ProblemError(
                status_code=409,
                code="phone_taken",
                title=f"This phone number is {owner.name}'s",
            )
        CustomerAlias.objects.create(tenant=tenant, created_by=user, id=customer_id, customer=owner)
        return owner
    customer: Customer = Customer.objects.create(
        tenant=tenant,
        created_by=user,
        **({"id": customer_id} if customer_id is not None else {}),
        name=name,
        phone=phone,
        address=fields.get("address", "").strip(),
        note=fields.get("note", "").strip(),
    )
    return customer


@transaction.atomic
def update_customer(*, tenant: Tenant, customer_id: UUID, changes: dict[str, Any]) -> Customer:
    """Change a customer's details, or hide them from the counter (their bills and what they owe
    stay). Only what was sent changes."""
    assert set(changes) <= CUSTOMER_FIELDS, changes  # noqa: S101
    customer = locked_customer(tenant, customer_id)
    for key, raw in changes.items():
        value = raw.strip() if isinstance(raw, str) else raw
        if key == "name" and not value:
            raise _invalid("A name is required")
        if key == "phone":
            value = normalise_phone(value)
            owner = _phone_owner(tenant, value, but=customer)
            if owner is not None:
                raise ProblemError(
                    status_code=409,
                    code="phone_taken",
                    title=f"This phone number is {owner.name}'s",
                )
        setattr(customer, key, value)
    customer.save()
    return customer


def locked_customer(tenant: Tenant, customer_id: Any) -> Customer:
    customer: Customer = Customer.objects.for_tenant(tenant).select_for_update().get(pk=customer_id)
    return customer


def post_to_ledger(
    *,
    tenant: Tenant,
    user: User,
    customer: Customer,
    kind: str,
    amount_npr: int,
    sale: Any = None,
    sale_return: Any = None,
    payment: CustomerPayment | None = None,
) -> None:
    """One statement line, and the balance kept in step. The caller has locked `customer`."""
    if amount_npr == 0:
        return
    customer.balance_npr += amount_npr
    customer.save(update_fields=["balance_npr", "updated_at"])
    CustomerLedgerEntry.objects.create(
        tenant=tenant,
        created_by=user,
        customer=customer,
        kind=kind,
        amount_npr=amount_npr,
        balance_after_npr=customer.balance_npr,
        sale=sale,
        sale_return=sale_return,
        payment=payment,
    )


# --- Payments received ---


@dataclass(frozen=True)
class ReceiveIn:
    client_uuid: UUID
    customer_id: UUID
    amount_npr: int
    method: str  # PaymentMethod
    register: Register | None  # the counter it was received at; required for cash
    received_at: datetime
    note: str


@transaction.atomic
def receive_payment(*, tenant: Tenant, user: User, data: ReceiveIn) -> CustomerPayment:
    """A customer pays back what they owe, in part or in full; never more. Cash goes into the
    drawer of `register` and counts in its day (Q8). Sending the same `client_uuid` again changes
    nothing."""
    found: CustomerPayment | None = (
        CustomerPayment.objects.for_tenant(tenant).filter(client_uuid=data.client_uuid).first()
    )
    if found is not None:
        return found
    if data.register is not None:
        hold_drawer(data.register.pk)  # not while that counter's day is being closed
    if not 0 < data.amount_npr <= MAX_PAYMENT_NPR:
        raise _invalid("The amount must be more than 0")
    if data.method == PaymentMethod.CASH and data.register is None:
        raise _invalid(
            "Cash goes into a counter's drawer: receive it at a counter", "counter_needed"
        )
    target = find_customer(tenant, data.customer_id)
    if target is None:
        raise ProblemError(status_code=404, code="not_found", title="No such customer")
    customer = locked_customer(tenant, target.pk)
    if data.amount_npr > customer.balance_npr:
        raise ProblemError(
            status_code=409, code="more_than_owed", title="That is more than the customer owes"
        )
    payment: CustomerPayment = CustomerPayment.objects.create(
        tenant=tenant,
        created_by=user,
        client_uuid=data.client_uuid,
        customer=customer,
        amount_npr=data.amount_npr,
        method=data.method,
        register=data.register,
        received_at=data.received_at,
        note=data.note.strip(),
    )
    post_to_ledger(
        tenant=tenant,
        user=user,
        customer=customer,
        kind=CustomerLedgerEntry.Kind.PAYMENT,
        amount_npr=-data.amount_npr,
        payment=payment,
    )
    return payment


@transaction.atomic
def reverse_payment(
    *, tenant: Tenant, user: User, payment_id: UUID, reason: str
) -> CustomerPayment | None:
    """A payment entered wrongly: it stays, marked reversed, and its amount is owed again. While
    its counter's day is open, cash also leaves that day's expected cash; a closed day never
    changes. Reversing twice changes nothing. None when not in this shop."""
    payment: CustomerPayment | None = (
        CustomerPayment.objects.for_tenant(tenant).select_for_update().filter(pk=payment_id).first()
    )
    if payment is None or payment.reversed_at is not None:
        return payment
    if not reason.strip():
        raise ProblemError(status_code=400, code="reason_required", title="Say why")
    if payment.register_id is not None:
        hold_drawer(payment.register_id)  # wholly before or after that counter's day closes
    customer = locked_customer(tenant, payment.customer_id)
    payment.reversed_at = timezone.now()
    payment.reversed_by = user
    payment.reverse_reason = reason.strip()
    payment.save(update_fields=["reversed_at", "reversed_by", "reverse_reason", "updated_at"])
    post_to_ledger(
        tenant=tenant,
        user=user,
        customer=customer,
        kind=CustomerLedgerEntry.Kind.PAYMENT_REVERSED,
        amount_npr=payment.amount_npr,
        payment=payment,
    )
    return payment


# --- Customers made at the counter (sync push) ---

CustomerRefusal = Literal["customer_not_allowed", "phone_invalid", "validation_error"]
CUSTOMER_REFUSALS: tuple[CustomerRefusal, ...] = (
    "customer_not_allowed",
    "phone_invalid",
    "validation_error",
)


@dataclass(frozen=True)
class CustomerPushIn:
    id: UUID  # chosen by the counter
    name: str
    phone: str
    address: str
    note: str


@dataclass(frozen=True)
class CustomerPushResult:
    id: UUID
    status: Literal["saved", "duplicate", "refused"]
    customer: Customer | None = None  # who it is now: another customer when the phone was known
    code: CustomerRefusal | None = None


def push_customers(
    *, tenant: Tenant, user: User, customers: list[CustomerPushIn], may_manage: bool
) -> list[CustomerPushResult]:
    """Customers added at the counter, before the bills that name them. Each in its own savepoint:
    one refused does not block the others."""
    results = []
    for data in customers:
        found = find_customer(tenant, data.id)
        if found is not None:
            results.append(CustomerPushResult(data.id, "duplicate", found))
            continue
        if not may_manage:
            results.append(CustomerPushResult(data.id, "refused", code="customer_not_allowed"))
            continue
        fields = {
            "name": data.name,
            "phone": data.phone,
            "address": data.address,
            "note": data.note,
        }
        try:
            with transaction.atomic():
                made = create_customer(tenant=tenant, user=user, fields=fields, customer_id=data.id)
        except ProblemError as problem:
            code: CustomerRefusal = (
                "phone_invalid" if problem.problem_code == "phone_invalid" else "validation_error"
            )
            results.append(CustomerPushResult(data.id, "refused", code=code))
            continue
        results.append(CustomerPushResult(data.id, "saved", made))
    return results
