"""Suppliers, purchases and supplier payments (2C): every write, each in one transaction.

Locks are always taken in the same order: purchase → supplier → items → stock totals, so two
requests about the same supplier or items wait for each other instead of deadlocking.
"""

from dataclasses import dataclass
from datetime import date
from typing import Any
from uuid import UUID

from django.db import transaction
from django.utils import timezone
from uuid_utils.compat import uuid7

from apps.accounts.models import User
from apps.catalog.models import Variant
from apps.core.problems import ProblemError
from apps.inventory.models import StockMovement
from apps.inventory.services import MovementLine, default_outlet, record_movements
from apps.sales.pricing import half_up
from apps.sales.shop_settings import shop_settings
from apps.tenancy.models import Tenant

from .models import Purchase, PurchaseLine, Supplier, SupplierLedgerEntry, SupplierPayment

MAX_LINES = 500
MAX_QTY = 10_000
MAX_UNIT_COST = 10_000_000  # NPR 1,00,00,000 a piece: a typo, not a kurtha
SUPPLIER_FIELDS = frozenset({"name", "phone", "address", "pan_no", "is_active"})


def _invalid(title: str) -> ProblemError:
    return ProblemError(status_code=400, code="validation_error", title=title)


def _not_in_future(day: date) -> None:
    if day > timezone.localdate():
        raise _invalid("The date is in the future")


# --- Suppliers ---


def _check_name_free(tenant: Tenant, name: str, but: Supplier | None = None) -> None:
    taken = Supplier.objects.for_tenant(tenant).filter(name__iexact=name)
    if but is not None:
        taken = taken.exclude(pk=but.pk)
    if taken.exists():
        raise ProblemError(
            status_code=409, code="already_exists", title="A supplier with this name exists"
        )


@transaction.atomic
def create_supplier(*, tenant: Tenant, user: User, fields: dict[str, Any]) -> Supplier:
    """`fields`: name (required), phone, address, pan_no. Names are unique in the shop."""
    assert set(fields) <= SUPPLIER_FIELDS, fields  # noqa: S101 (the serializer passes known fields)
    name = fields["name"].strip()
    if not name:
        raise _invalid("A name is required")
    _check_name_free(tenant, name)
    supplier: Supplier = Supplier.objects.create(
        tenant=tenant,
        created_by=user,
        name=name,
        phone=fields.get("phone", "").strip(),
        address=fields.get("address", "").strip(),
        pan_no=fields.get("pan_no", ""),
    )
    return supplier


@transaction.atomic
def update_supplier(*, tenant: Tenant, supplier_id: UUID, changes: dict[str, Any]) -> Supplier:
    """Change a supplier's details, or deactivate it (it then cannot be bought from; its
    purchases and balance stay). Only what was sent changes."""
    assert set(changes) <= SUPPLIER_FIELDS, changes  # noqa: S101
    supplier: Supplier = Supplier.objects.for_tenant(tenant).select_for_update().get(pk=supplier_id)
    for key, value in changes.items():
        value = value.strip() if isinstance(value, str) else value
        if key == "name":
            if not value:
                raise _invalid("A name is required")
            _check_name_free(tenant, value, but=supplier)
        setattr(supplier, key, value)
    supplier.save()
    return supplier


def _post_to_ledger(
    *,
    tenant: Tenant,
    user: User,
    supplier: Supplier,
    kind: str,
    amount_npr: int,
    purchase: Purchase | None = None,
    payment: SupplierPayment | None = None,
) -> None:
    """One statement line, and the balance kept in step. The caller has locked `supplier`."""
    if amount_npr == 0:
        return
    supplier.balance_npr += amount_npr
    supplier.save(update_fields=["balance_npr", "updated_at"])
    SupplierLedgerEntry.objects.create(
        tenant=tenant,
        created_by=user,
        supplier=supplier,
        kind=kind,
        amount_npr=amount_npr,
        balance_after_npr=supplier.balance_npr,
        purchase=purchase,
        payment=payment,
    )


def _locked_supplier(tenant: Tenant, supplier_id: Any) -> Supplier:
    supplier: Supplier = Supplier.objects.for_tenant(tenant).select_for_update().get(pk=supplier_id)
    return supplier


# --- Purchases ---


@dataclass(frozen=True)
class PurchaseLineIn:
    variant: Variant
    qty: int
    unit_cost_npr: int  # as on the supplier's bill, before VAT


@dataclass(frozen=True)
class PurchaseIn:
    client_uuid: UUID
    supplier_id: UUID
    ref_no: str
    billed_on: date
    with_vat: bool
    lines: list[PurchaseLineIn]
    paid_npr: int
    paid_by: str | None  # PaymentMethod; needed when something was paid
    note: str


@transaction.atomic
def post_purchase(*, tenant: Tenant, user: User, data: PurchaseIn) -> Purchase:
    """Save a supplier's bill: the pieces go into stock, each item's cost becomes this bill's
    (Q3; with VAT only if the shop counts it, Q5), and the supplier's balance grows by what is
    still to pay. The server adds it all up again. Sending the same `client_uuid` again changes
    nothing."""
    found: Purchase | None = (
        Purchase.objects.for_tenant(tenant).filter(client_uuid=data.client_uuid).first()
    )
    if found is not None:
        return found
    ref_no = data.ref_no.strip()
    if not ref_no:
        raise _invalid("The supplier's bill number is required")
    _not_in_future(data.billed_on)
    if not data.lines or len(data.lines) > MAX_LINES:
        raise _invalid("A purchase has 1 to 500 items")
    if len({line.variant.pk for line in data.lines}) != len(data.lines):
        raise _invalid("Each item appears once")
    if any(
        not 0 < line.qty <= MAX_QTY or not 0 <= line.unit_cost_npr <= MAX_UNIT_COST
        for line in data.lines
    ):
        raise _invalid("A quantity or cost is out of range")

    supplier = _locked_supplier(tenant, data.supplier_id)
    if not supplier.is_active:
        raise _invalid("This supplier is not active")
    if (
        Purchase.objects.for_tenant(tenant)
        .filter(supplier=supplier, ref_no__iexact=ref_no, status=Purchase.Status.POSTED)
        .exists()
    ):
        raise ProblemError(
            status_code=409,
            code="supplier_bill_exists",
            title="This supplier's bill was already entered",
        )

    settings = shop_settings(tenant)
    rate = settings.vat_rate_bp if data.with_vat else 0
    vat_in_cost = data.with_vat and settings.purchase_vat_in_cost

    def cost_set(unit_cost: int) -> int:
        return unit_cost + half_up(unit_cost * rate, 10_000) if vat_in_cost else unit_cost

    totals = [line.qty * line.unit_cost_npr for line in data.lines]
    vats = [half_up(total * rate, 10_000) for total in totals]  # half up per line (rule)
    subtotal, vat = sum(totals), sum(vats)
    if not 0 <= data.paid_npr <= subtotal + vat:
        raise _invalid("Paid must be between 0 and the total")
    if data.paid_npr and not data.paid_by:
        raise _invalid("Say how it was paid")

    variants: dict[Any, Variant] = {
        v.pk: v
        for v in Variant.objects.for_tenant(tenant)
        .select_for_update()
        .filter(pk__in=[line.variant.pk for line in data.lines])
        .order_by("pk")
    }
    now = timezone.now()
    outlet = default_outlet(tenant)
    purchase: Purchase = Purchase.objects.create(
        tenant=tenant,
        created_by=user,
        client_uuid=data.client_uuid,
        outlet=outlet,
        supplier=supplier,
        ref_no=ref_no,
        billed_on=data.billed_on,
        with_vat=data.with_vat,
        vat_rate_bp=rate,
        vat_in_cost=vat_in_cost,
        subtotal_npr=subtotal,
        vat_npr=vat,
        total_npr=subtotal + vat,
        paid_npr=data.paid_npr,
        note=data.note.strip(),
    )
    PurchaseLine.objects.bulk_create(
        PurchaseLine(
            tenant=tenant,
            created_by=user,
            purchase=purchase,
            variant_id=line.variant.pk,
            qty=line.qty,
            unit_cost_npr=line.unit_cost_npr,
            line_total_npr=total,
            vat_npr=line_vat,
            cost_set_npr=cost_set(line.unit_cost_npr),
            cost_before_npr=variants[line.variant.pk].cost_npr,
        )
        for line, total, line_vat in zip(data.lines, totals, vats, strict=True)
    )
    for line in data.lines:
        variant = variants[line.variant.pk]
        variant.cost_npr = cost_set(line.unit_cost_npr)
        variant.updated_at = now  # bulk_update skips auto_now; the counter's sync reads it
    Variant.objects.bulk_update(variants.values(), ["cost_npr", "updated_at"])
    record_movements(
        tenant=tenant,
        user=user,
        outlet=outlet,
        lines=[
            MovementLine(variants[line.variant.pk], line.qty, cost_set(line.unit_cost_npr))
            for line in data.lines
        ],
        kind=StockMovement.Kind.PURCHASE,
        source=purchase,
        occurred_at=now,
    )

    _post_to_ledger(
        tenant=tenant,
        user=user,
        supplier=supplier,
        kind=SupplierLedgerEntry.Kind.PURCHASE,
        amount_npr=purchase.total_npr,
        purchase=purchase,
    )
    if data.paid_npr:
        payment: SupplierPayment = SupplierPayment.objects.create(
            tenant=tenant,
            created_by=user,
            client_uuid=UUID(str(uuid7())),
            supplier=supplier,
            purchase=purchase,
            amount_npr=data.paid_npr,
            method=data.paid_by,
            paid_on=data.billed_on,
        )
        _post_to_ledger(
            tenant=tenant,
            user=user,
            supplier=supplier,
            kind=SupplierLedgerEntry.Kind.PAYMENT,
            amount_npr=-data.paid_npr,
            purchase=purchase,
            payment=payment,
        )
    return purchase


@transaction.atomic
def cancel_purchase(
    *, tenant: Tenant, user: User, purchase_id: UUID, reason: str
) -> Purchase | None:
    """Cancel a purchase entered wrongly (Q7): its pieces go back out, its amount comes off the
    supplier's balance, and it stays, marked cancelled. Payments made stay: if more was paid than
    is now owed, the supplier owes the shop. An item's old cost comes back only if this purchase's
    cost is still its cost. Cancelling twice changes nothing. None when not in this shop."""
    purchase: Purchase | None = (
        Purchase.objects.for_tenant(tenant).select_for_update().filter(pk=purchase_id).first()
    )
    if purchase is None or purchase.status == Purchase.Status.CANCELLED:
        return purchase
    if not reason.strip():
        raise ProblemError(status_code=400, code="reason_required", title="Say why")
    supplier = _locked_supplier(tenant, purchase.supplier_id)
    lines = list(PurchaseLine.objects.for_tenant(tenant).filter(purchase=purchase))
    variants: dict[Any, Variant] = {
        v.pk: v
        for v in Variant.objects.for_tenant(tenant)
        .select_for_update()
        .filter(pk__in=[line.variant_id for line in lines])
        .order_by("pk")
    }
    # Items bought again since: their cost is a later purchase's now, whatever its value.
    bought_since = set(
        PurchaseLine.objects.for_tenant(tenant)
        .filter(
            variant_id__in=variants,
            purchase__status=Purchase.Status.POSTED,
            purchase__created_at__gt=purchase.created_at,
        )
        .values_list("variant_id", flat=True)
    )
    now = timezone.now()
    restored = []
    for line in lines:
        variant = variants[line.variant_id]
        if variant.cost_npr == line.cost_set_npr and variant.pk not in bought_since:
            variant.cost_npr = line.cost_before_npr
            variant.updated_at = now
            restored.append(variant)
    Variant.objects.bulk_update(restored, ["cost_npr", "updated_at"])
    record_movements(
        tenant=tenant,
        user=user,
        outlet=purchase.outlet,
        lines=[
            MovementLine(variants[line.variant_id], -line.qty, line.cost_set_npr) for line in lines
        ],
        kind=StockMovement.Kind.CANCEL_REVERSAL,
        source=purchase,
        occurred_at=now,
    )
    purchase.status = Purchase.Status.CANCELLED
    purchase.cancelled_at = now
    purchase.cancelled_by = user
    purchase.cancel_reason = reason.strip()
    purchase.save(
        update_fields=["status", "cancelled_at", "cancelled_by", "cancel_reason", "updated_at"]
    )
    _post_to_ledger(
        tenant=tenant,
        user=user,
        supplier=supplier,
        kind=SupplierLedgerEntry.Kind.PURCHASE_CANCELLED,
        amount_npr=-purchase.total_npr,
        purchase=purchase,
    )
    return purchase


# --- Paying suppliers ---


@dataclass(frozen=True)
class PaymentIn:
    client_uuid: UUID
    supplier_id: UUID
    amount_npr: int
    method: str  # PaymentMethod
    paid_on: date
    note: str


@transaction.atomic
def pay_supplier(*, tenant: Tenant, user: User, data: PaymentIn) -> SupplierPayment:
    """Pay what is owed, in part or in full. Never more than is owed, and never from the drawer
    (Q9). Sending the same `client_uuid` again changes nothing."""
    found: SupplierPayment | None = (
        SupplierPayment.objects.for_tenant(tenant).filter(client_uuid=data.client_uuid).first()
    )
    if found is not None:
        return found
    _not_in_future(data.paid_on)
    supplier = _locked_supplier(tenant, data.supplier_id)
    if data.amount_npr <= 0:
        raise _invalid("The amount must be more than 0")
    if data.amount_npr > supplier.balance_npr:
        raise ProblemError(
            status_code=409, code="more_than_owed", title="That is more than the shop owes"
        )
    payment: SupplierPayment = SupplierPayment.objects.create(
        tenant=tenant,
        created_by=user,
        client_uuid=data.client_uuid,
        supplier=supplier,
        amount_npr=data.amount_npr,
        method=data.method,
        paid_on=data.paid_on,
        note=data.note.strip(),
    )
    _post_to_ledger(
        tenant=tenant,
        user=user,
        supplier=supplier,
        kind=SupplierLedgerEntry.Kind.PAYMENT,
        amount_npr=-data.amount_npr,
        payment=payment,
    )
    return payment


@transaction.atomic
def reverse_payment(
    *, tenant: Tenant, user: User, payment_id: UUID, reason: str
) -> SupplierPayment | None:
    """A payment entered wrongly: it stays, marked reversed, and its amount is owed again.
    Reversing twice changes nothing. None when not in this shop."""
    payment: SupplierPayment | None = (
        SupplierPayment.objects.for_tenant(tenant).select_for_update().filter(pk=payment_id).first()
    )
    if payment is None or payment.reversed_at is not None:
        return payment
    if not reason.strip():
        raise ProblemError(status_code=400, code="reason_required", title="Say why")
    supplier = _locked_supplier(tenant, payment.supplier_id)
    payment.reversed_at = timezone.now()
    payment.reversed_by = user
    payment.reverse_reason = reason.strip()
    payment.save(update_fields=["reversed_at", "reversed_by", "reverse_reason", "updated_at"])
    _post_to_ledger(
        tenant=tenant,
        user=user,
        supplier=supplier,
        kind=SupplierLedgerEntry.Kind.PAYMENT_REVERSED,
        amount_npr=payment.amount_npr,
        payment=payment,
    )
    return payment
