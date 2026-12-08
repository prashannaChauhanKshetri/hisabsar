"""Recording bills sent by counter devices (plan §8.1 step 6, §8.4), and the shop's bill settings.

`push_sales` takes the device's outbox in order and answers per bill: saved, duplicate (already
here: the push was a retry) or refused with a stable code. A refused bill stays on the device as
"needs attention"; it is never dropped and never quietly "fixed" here.
"""

from dataclasses import dataclass
from datetime import datetime
from typing import IO, Any, Literal
from uuid import UUID

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.utils import timezone
from uuid_utils.compat import uuid7

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.audit.services import record as audit
from apps.catalog.models import Variant
from apps.catalog.photos import prepare_photo
from apps.core.bsdate import fiscal_year_of
from apps.core.locks import hold_drawer
from apps.core.problems import ProblemError
from apps.inventory.models import StockMovement
from apps.inventory.services import MovementLine, record_movements
from apps.parties.models import CustomerLedgerEntry
from apps.parties.services import find_customer, locked_customer, post_to_ledger
from apps.tenancy.models import Register, Tenant

from .models import (
    BillSequence,
    Payment,
    Refund,
    Sale,
    SaleLine,
    SaleReturn,
    SaleReturnLine,
)
from .pricing import (
    BillAmounts,
    Discount,
    LineInput,
    PricingError,
    VatMode,
    compute_bill,
    share_of,
)
from .selectors import bill_prefix_locked
from .shop_settings import shop_settings

RefusalCode = Literal[
    "bill_number_invalid",
    "unknown_variant",
    "invalid_discount",
    "invalid_sale",
    "totals_mismatch",
    "payments_mismatch",
    "exchange_invalid",
    "exchange_bill_changed",
    "unknown_customer",
    "credit_needs_customer",
    "credit_not_allowed",
    "exchange_credit_bill",
]
REFUSAL_CODES: tuple[RefusalCode, ...] = (
    "bill_number_invalid",
    "unknown_variant",
    "invalid_discount",
    "invalid_sale",
    "totals_mismatch",
    "payments_mismatch",
    "exchange_invalid",
    "exchange_bill_changed",
    "unknown_customer",
    "credit_needs_customer",
    "credit_not_allowed",
    "exchange_credit_bill",
)


# How each pushed item is answered; shared by bills and cash steps.
PUSH_STATUSES = ("saved", "duplicate", "refused")


class SaleRefused(Exception):
    def __init__(self, code: RefusalCode, message: str) -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class LineIn:
    variant_id: UUID
    qty: int
    unit_price_npr: int
    discount: Discount | None = None


@dataclass(frozen=True)
class PaymentIn:
    method: str
    amount_npr: int
    tendered_npr: int | None = None  # cash handed over; None = exact


@dataclass(frozen=True)
class TotalsIn:
    """What the device computed and printed. Checked, never trusted."""

    subtotal_npr: int
    discount_npr: int
    vat_npr: int
    total_npr: int


@dataclass(frozen=True)
class SaleIn:
    client_uuid: UUID
    bill_no: str
    seq: int
    billed_at: datetime
    vat_mode: VatMode
    vat_rate_bp: int
    bill_discount: Discount | None
    lines: list[LineIn]
    payments: list[PaymentIn]
    totals: TotalsIn
    exchange: "ExchangeIn | None" = None
    customer_id: UUID | None = None  # required for a CREDIT payment (2D)


@dataclass(frozen=True)
class ReturnLineIn:
    sale_line_id: UUID
    qty: int
    damaged: bool


@dataclass(frozen=True)
class ExchangeIn:
    """Items brought back from an earlier bill, paid for with this one (plan §8.3, 1D.4)."""

    sale_id: UUID
    lines: list[ReturnLineIn]
    refund_method: str  # for the difference, when the new items cost less


@dataclass(frozen=True)
class PushResult:
    client_uuid: UUID
    status: Literal["saved", "duplicate", "refused"]
    sale: Sale | None = None
    code: RefusalCode | None = None


def push_sales(
    *,
    tenant: Tenant,
    user: User,
    register: Register,
    sales: list[SaleIn],
    may_return: bool = False,
    may_give_credit: bool = False,
) -> list[PushResult]:
    """Record each bill in its own savepoint: one refused bill does not block the others.

    `may_return`: the user may take items back, so their bills may be exchanges.
    `may_give_credit`: the user may leave part of a bill on credit (2D).
    """
    highest_seq = max((data.seq for data in sales), default=0)
    return [
        _push_one(
            tenant=tenant,
            user=user,
            register=register,
            data=data,
            highest_seq=highest_seq,
            may_return=may_return,
            may_give_credit=may_give_credit,
        )
        for data in sales
    ]


def _existing(tenant: Tenant, client_uuid: UUID) -> Sale | None:
    sale: Sale | None = Sale.objects.for_tenant(tenant).filter(client_uuid=client_uuid).first()
    return sale


def _push_one(
    *,
    tenant: Tenant,
    user: User,
    register: Register,
    data: SaleIn,
    highest_seq: int,
    may_return: bool,
    may_give_credit: bool,
) -> PushResult:
    found = _existing(tenant, data.client_uuid)
    if found is not None:
        return PushResult(data.client_uuid, "duplicate", found)
    try:
        if not may_give_credit and any(p.method == Payment.Method.CREDIT for p in data.payments):
            raise SaleRefused("credit_not_allowed", "Not allowed to give credit")
        with transaction.atomic():
            sale = record_sale(
                tenant=tenant, user=user, register=register, data=data, highest_seq=highest_seq
            )
            if data.exchange is not None:
                if not may_return:
                    raise SaleRefused("exchange_invalid", "Not allowed to take items back")
                _exchange(
                    tenant=tenant, user=user, new_sale=sale, data=data, exchange=data.exchange
                )
    except SaleRefused as refused:
        return PushResult(data.client_uuid, "refused", code=refused.code)
    except IntegrityError:
        # Another request saved the same bill a moment ago (a retry racing the first push).
        found = _existing(tenant, data.client_uuid)
        if found is not None:
            return PushResult(data.client_uuid, "duplicate", found)
        return PushResult(data.client_uuid, "refused", code="invalid_sale")
    return PushResult(data.client_uuid, "saved", sale)


def _check_payments(
    payments: list[PaymentIn], total_npr: int, *, exchange: bool = False
) -> list[Payment]:
    methods = [p.method for p in payments]
    if len(set(methods)) != len(methods) or not set(methods) <= set(Payment.Method.values):
        raise SaleRefused("payments_mismatch", "Each payment method can be used once")
    if Payment.Method.EXCHANGE in methods and not exchange:
        raise SaleRefused("payments_mismatch", "Only an exchange is paid with returned items")
    if sum(p.amount_npr for p in payments) != total_npr:
        raise SaleRefused("payments_mismatch", "Payments do not add up to the total")
    rows = []
    for p in payments:
        tendered = p.amount_npr if p.tendered_npr is None else p.tendered_npr
        if p.amount_npr <= 0 or tendered < p.amount_npr:
            raise SaleRefused("payments_mismatch", "Payment amounts are not valid")
        if p.method != Payment.Method.CASH and tendered != p.amount_npr:
            raise SaleRefused("payments_mismatch", "Only cash can have change")
        rows.append(
            Payment(
                method=p.method,
                amount_npr=p.amount_npr,
                tendered_npr=tendered,
                change_npr=tendered - p.amount_npr,
            )
        )
    return rows


def _compute(data: SaleIn) -> BillAmounts:
    try:
        bill = compute_bill(
            [LineInput(line.unit_price_npr, line.qty, line.discount) for line in data.lines],
            bill_discount=data.bill_discount,
            vat_mode=data.vat_mode,
            vat_rate_bp=data.vat_rate_bp,
        )
    except PricingError as error:
        raise SaleRefused(error.code, str(error)) from error
    t = data.totals
    if (bill.subtotal_npr, bill.discount_npr, bill.vat_npr, bill.total_npr) != (
        t.subtotal_npr,
        t.discount_npr,
        t.vat_npr,
        t.total_npr,
    ):
        raise SaleRefused("totals_mismatch", "The bill's totals do not add up")
    return bill


@transaction.atomic
def record_sale(
    *, tenant: Tenant, user: User, register: Register, data: SaleIn, highest_seq: int = 0
) -> Sale:
    """One bill: check it, then write it, its lines, payments, stock and the bill counter.

    Two devices set to the same register can print the same number while offline. The second bill
    to arrive gets the next free number and keeps the printed one on record (owner's decision,
    1C.6). `highest_seq` is the highest number the device sent along, so the new number is not one
    it has already printed.
    """
    hold_drawer(register.pk)  # not while the counter's day is being closed
    fiscal_year = fiscal_year_of(data.billed_at)
    series = f"{shop_settings(tenant).bill_prefix}-{register.code}-{fiscal_year.code}"
    expected_no = f"{series}-{data.seq:06d}"
    if data.seq < 1 or data.bill_no != expected_no:
        raise SaleRefused("bill_number_invalid", f"Expected bill number {expected_no}")

    variants: dict[UUID, Variant] = {
        v.pk: v
        for v in Variant.objects.for_tenant(tenant)
        .select_related("product")
        .filter(pk__in={line.variant_id for line in data.lines})
    }
    if any(line.variant_id not in variants for line in data.lines):
        raise SaleRefused("unknown_variant", "An item on the bill is not in this shop")

    bill = _compute(data)
    payments = _check_payments(data.payments, bill.total_npr, exchange=data.exchange is not None)
    customer = find_customer(tenant, data.customer_id) if data.customer_id else None
    if data.customer_id and customer is None:
        raise SaleRefused("unknown_customer", "The bill's customer is not in this shop")
    credit = sum(p.amount_npr for p in payments if p.method == Payment.Method.CREDIT)
    if credit and customer is None:
        raise SaleRefused("credit_needs_customer", "Credit is given to a named customer")

    BillSequence.objects.bulk_create(
        [BillSequence(tenant=tenant, register=register, fiscal_year_bs=fiscal_year.code)],
        ignore_conflicts=True,
    )
    # Locked until this bill is saved, so two pushes never take the same number.
    sequence: BillSequence = (
        BillSequence.objects.for_tenant(tenant)
        .select_for_update()
        .get(register=register, fiscal_year_bs=fiscal_year.code)
    )
    seq = data.seq
    taken = Sale.objects.for_tenant(tenant).filter(
        register=register, fiscal_year_bs=fiscal_year.code, seq=seq
    )
    if taken.exists():
        seq = max(sequence.last_seq, highest_seq) + 1

    sale: Sale = Sale.objects.create(
        tenant=tenant,
        created_by=user,
        outlet=register.outlet,
        register=register,
        client_uuid=data.client_uuid,
        bill_no=f"{series}-{seq:06d}",
        printed_bill_no=data.bill_no if seq != data.seq else "",
        fiscal_year_bs=fiscal_year.code,
        seq=seq,
        vat_mode=data.vat_mode,
        vat_rate_bp=data.vat_rate_bp,
        bill_discount_type=data.bill_discount.type if data.bill_discount else "",
        bill_discount_value=data.bill_discount.value if data.bill_discount else 0,
        subtotal_npr=bill.subtotal_npr,
        discount_npr=bill.discount_npr,
        vat_npr=bill.vat_npr,
        total_npr=bill.total_npr,
        billed_at=data.billed_at,
        customer=customer,
    )
    SaleLine.objects.bulk_create(
        SaleLine(
            tenant=tenant,
            created_by=user,
            sale=sale,
            variant=variants[line.variant_id],
            position=position,
            product_name=variants[line.variant_id].product.name,
            product_name_ne=variants[line.variant_id].product.name_ne,
            product_code=variants[line.variant_id].product.code,
            size=variants[line.variant_id].size,
            colour=variants[line.variant_id].colour,
            qty=line.qty,
            unit_price_npr=line.unit_price_npr,
            unit_cost_npr=variants[line.variant_id].cost_npr,
            discount_type=line.discount.type if line.discount else "",
            discount_value=line.discount.value if line.discount else 0,
            line_discount_npr=amounts.line_discount_npr,
            bill_discount_npr=amounts.bill_discount_npr,
            vat_npr=amounts.vat_npr,
            total_npr=amounts.total_npr,
        )
        for position, (line, amounts) in enumerate(zip(data.lines, bill.lines, strict=True))
    )
    for payment in payments:
        payment.tenant = tenant
        payment.created_by = user
        payment.sale = sale
    Payment.objects.bulk_create(payments)

    # Selling more than the recorded stock is allowed (P8): the item is already in the bag.
    record_movements(
        tenant=tenant,
        user=user,
        outlet=register.outlet,
        lines=[
            MovementLine(variants[line.variant_id], -line.qty, variants[line.variant_id].cost_npr)
            for line in data.lines
        ],
        kind=StockMovement.Kind.SALE,
        source=sale,
        occurred_at=data.billed_at,
    )

    sequence.last_seq = max(sequence.last_seq, seq)
    sequence.save(update_fields=["last_seq", "updated_at"])
    if credit and customer is not None:
        # No limit to check (Q10): credit never stops a bill.
        post_to_ledger(
            tenant=tenant,
            user=user,
            customer=locked_customer(tenant, customer.pk),
            kind=CustomerLedgerEntry.Kind.CREDIT,
            amount_npr=credit,
            sale=sale,
        )
    return sale


@transaction.atomic
def cancel_sale(
    *, tenant: Tenant, user: User, sale_id: UUID, reason: str, refund_method: str | None = None
) -> Sale | None:
    """Cancel a bill, at any time (R3): its stock comes back and its money is given back, today.

    The bill keeps its number and every amount. `refund_method` None gives the money back the way
    it was paid. A bill is cancelled once, so a repeated request (a retry after a lost answer)
    changes nothing: the bill's id is its own idempotency key. None when it is not in this shop.
    """
    sale: Sale | None = (
        Sale.objects.for_tenant(tenant).select_for_update().filter(pk=sale_id).first()
    )
    if sale is None or sale.status == Sale.Status.CANCELLED:
        return sale
    hold_drawer(sale.register_id)  # the refund belongs wholly to one day
    if SaleReturn.objects.for_tenant(tenant).filter(sale=sale).exists():
        raise ProblemError(
            status_code=409,
            code="bill_has_returns",
            title="Items were already returned from this bill",
        )

    now = timezone.now()
    sale.status = Sale.Status.CANCELLED
    sale.cancelled_at = now
    sale.cancelled_by = user
    sale.cancel_reason = reason
    sale.save(
        update_fields=["status", "cancelled_at", "cancelled_by", "cancel_reason", "updated_at"]
    )

    lines = SaleLine.objects.for_tenant(tenant).filter(sale=sale).select_related("variant")
    record_movements(
        tenant=tenant,
        user=user,
        outlet=sale.outlet,
        lines=[MovementLine(line.variant, line.qty, line.unit_cost_npr) for line in lines],
        kind=StockMovement.Kind.CANCEL_REVERSAL,
        source=sale,
        occurred_at=now,
    )

    payments = Payment.objects.for_tenant(tenant).filter(sale=sale)
    amounts = {p.method: p.amount_npr for p in payments}
    credit = amounts.get(Payment.Method.CREDIT, 0)
    if Payment.Method.EXCHANGE in amounts:
        # The returned items were worth that money: the whole bill goes back as money (R5).
        refund_method = refund_method or Payment.Method.CASH
    if refund_method and amounts:
        # What was left on credit comes off what they owe; only what was paid goes back as money.
        amounts = {Payment.Method.CREDIT: credit, refund_method: sale.total_npr - credit}
    Refund.objects.bulk_create(
        Refund(tenant=tenant, created_by=user, sale=sale, method=method, amount_npr=amount)
        for method, amount in amounts.items()
        if amount > 0
    )
    if credit and sale.customer_id is not None:
        # If they had paid it already, they are now paid ahead (2D §6.4).
        post_to_ledger(
            tenant=tenant,
            user=user,
            customer=locked_customer(tenant, sale.customer_id),
            kind=CustomerLedgerEntry.Kind.BILL_CANCELLED,
            amount_npr=-credit,
            sale=sale,
        )
    audit(
        tenant=tenant,
        actor=user,
        action=AuditLog.Action.SALE_CANCELLED,
        object_type="Sale",
        object_id=str(sale.pk),
        bill_no=sale.bill_no,
        total_npr=sale.total_npr,
        reason=reason,
    )
    return sale


@transaction.atomic
def return_items(
    *,
    tenant: Tenant,
    user: User,
    sale_id: UUID,
    client_uuid: UUID,
    lines: list[ReturnLineIn],
    refund_method: str,
) -> Sale | None:
    """Take items back from a bill, at any time (R1), and give back what the customer paid for them.

    Never more than was sold, counting earlier returns. Damaged items do not go back into stock
    (R4). Sending the same `client_uuid` again changes nothing. None when the bill is not in this
    shop.
    """
    # Locked, so two returns (or a return and a cancel) at once cannot both take the same item.
    sale: Sale | None = (
        Sale.objects.for_tenant(tenant).select_for_update().filter(pk=sale_id).first()
    )
    if sale is None:
        return None
    if SaleReturn.objects.for_tenant(tenant).filter(client_uuid=client_uuid).exists():
        return sale
    hold_drawer(sale.register_id)  # the refund belongs wholly to one day
    returned = _take_back(tenant=tenant, user=user, sale=sale, client_uuid=client_uuid, lines=lines)
    off_credit = _take_off_credit(tenant=tenant, user=user, sale=sale, returned=returned)
    refunds = {Payment.Method.CREDIT: off_credit, refund_method: returned.total_npr - off_credit}
    Refund.objects.bulk_create(
        Refund(
            tenant=tenant,
            created_by=user,
            sale=sale,
            sale_return=returned,
            method=method,
            amount_npr=amount,
        )
        for method, amount in refunds.items()
        if amount > 0
    )
    return sale


def _take_off_credit(*, tenant: Tenant, user: User, sale: Sale, returned: SaleReturn) -> int:
    """Q12: items back from a bill left on credit come off what the customer owes first, up to the
    bill's credit not already taken off, and never below 0. Returns how much came off."""
    if sale.customer_id is None:
        return 0
    given = (
        Payment.objects.for_tenant(tenant)
        .filter(sale=sale, method=Payment.Method.CREDIT)
        .aggregate(total=Sum("amount_npr"))["total"]
        or 0
    )
    if not given:
        return 0
    taken = (
        Refund.objects.for_tenant(tenant)
        .filter(sale=sale, method=Payment.Method.CREDIT)
        .aggregate(total=Sum("amount_npr"))["total"]
        or 0
    )
    customer = locked_customer(tenant, sale.customer_id)
    off = max(0, min(returned.total_npr, given - taken, customer.balance_npr))
    post_to_ledger(
        tenant=tenant,
        user=user,
        customer=customer,
        kind=CustomerLedgerEntry.Kind.RETURN,
        amount_npr=-off,
        sale=sale,
        sale_return=returned,
    )
    return off


def _take_back(
    *, tenant: Tenant, user: User, sale: Sale, client_uuid: UUID, lines: list[ReturnLineIn]
) -> SaleReturn:
    """The return itself: numbered, at what the customer paid, and the stock back. The caller
    has locked `sale` and records how the money went back."""
    if sale.status == Sale.Status.CANCELLED:
        raise ProblemError(status_code=409, code="bill_cancelled", title="This bill was cancelled")

    sold: dict[UUID, SaleLine] = {
        line.pk: line
        for line in SaleLine.objects.for_tenant(tenant)
        .filter(sale=sale)
        .select_related("variant")
        .prefetch_related("returned")
    }
    if len({line.sale_line_id for line in lines}) != len(lines) or any(
        line.sale_line_id not in sold for line in lines
    ):
        raise ProblemError(
            status_code=400, code="validation_error", title="An item is not on this bill"
        )
    rows = []
    for line in lines:
        item = sold[line.sale_line_id]
        before = sum(r.qty for r in item.returned.all())
        if before + line.qty > item.qty:
            raise ProblemError(
                status_code=409, code="return_too_many", title="More than was sold on this bill"
            )
        rows.append(
            SaleReturnLine(
                tenant=tenant,
                created_by=user,
                sale_line=item,
                qty=line.qty,
                damaged=line.damaged,
                vat_npr=share_of(item.vat_npr, item.qty, before, line.qty),
                total_npr=share_of(item.total_npr, item.qty, before, line.qty),
            )
        )

    now = timezone.now()
    fiscal_year = fiscal_year_of(now)
    BillSequence.objects.bulk_create(
        [BillSequence(tenant=tenant, register=sale.register, fiscal_year_bs=fiscal_year.code)],
        ignore_conflicts=True,
    )
    sequence: BillSequence = (
        BillSequence.objects.for_tenant(tenant)
        .select_for_update()
        .get(register=sale.register, fiscal_year_bs=fiscal_year.code)
    )
    sequence.last_return_seq += 1
    sequence.save(update_fields=["last_return_seq", "updated_at"])
    prefix = shop_settings(tenant).bill_prefix
    series = f"{prefix}-{sale.register.code}-{fiscal_year.code}"
    returned: SaleReturn = SaleReturn.objects.create(
        tenant=tenant,
        created_by=user,
        sale=sale,
        client_uuid=client_uuid,
        return_no=f"{series}-R{sequence.last_return_seq:06d}",
        vat_npr=sum(row.vat_npr for row in rows),
        total_npr=sum(row.total_npr for row in rows),
    )
    for row in rows:
        row.sale_return = returned
    SaleReturnLine.objects.bulk_create(rows)

    good = [
        MovementLine(row.sale_line.variant, row.qty, row.sale_line.unit_cost_npr)
        for row in rows
        if not row.damaged
    ]
    if good:
        record_movements(
            tenant=tenant,
            user=user,
            outlet=sale.outlet,
            lines=good,
            kind=StockMovement.Kind.RETURN,
            source=returned,
            occurred_at=now,
        )
    audit(
        tenant=tenant,
        actor=user,
        action=AuditLog.Action.SALE_RETURNED,
        object_type="Sale",
        object_id=str(sale.pk),
        bill_no=sale.bill_no,
        return_no=returned.return_no,
        total_npr=returned.total_npr,
    )
    return returned


def _exchange(
    *, tenant: Tenant, user: User, new_sale: Sale, data: SaleIn, exchange: ExchangeIn
) -> None:
    """Take the items back and pay for `new_sale` with them (1D.4). The new bill keeps its full
    total; the returned value is a payment of the kind Exchange, and a refund of the same kind on
    the return, so only the difference counts as cash or QR. Raises SaleRefused, which undoes the
    new bill too."""
    old: Sale | None = (
        Sale.objects.for_tenant(tenant).select_for_update().filter(pk=exchange.sale_id).first()
    )
    if old is None:
        raise SaleRefused("exchange_invalid", "The bill the items came from is not in this shop")
    if Payment.objects.for_tenant(tenant).filter(sale=old, method=Payment.Method.CREDIT).exists():
        # Q12 would take the items off what is owed, not pay the new bill with them.
        raise SaleRefused("exchange_credit_bill", "Return the items, then sell the new ones")
    if old.register_id != new_sale.register_id:
        hold_drawer(old.register_id)  # the difference given back counts on the old bill's counter
    try:
        returned = _take_back(
            tenant=tenant, user=user, sale=old, client_uuid=data.client_uuid, lines=exchange.lines
        )
    except ProblemError as problem:
        code: RefusalCode = (
            "exchange_bill_changed"
            if problem.problem_code in {"bill_cancelled", "return_too_many"}
            else "exchange_invalid"
        )
        raise SaleRefused(code, str(problem.title)) from problem

    paid = {p.method: p.amount_npr for p in data.payments}
    credit = min(returned.total_npr, new_sale.total_npr)
    if paid.get(Payment.Method.EXCHANGE, 0) != credit:
        raise SaleRefused("exchange_invalid", f"The returned items pay {credit} of this bill")
    if exchange.refund_method not in (Payment.Method.CASH, Payment.Method.QR_STATIC):
        raise SaleRefused("exchange_invalid", "The difference goes back in cash or by QR")
    refunds = {Payment.Method.EXCHANGE: credit, exchange.refund_method: returned.total_npr - credit}
    Refund.objects.bulk_create(
        Refund(
            tenant=tenant,
            created_by=user,
            sale=old,
            sale_return=returned,
            method=method,
            amount_npr=amount,
        )
        for method, amount in refunds.items()
        if amount > 0
    )


# --- The shop's details and bill settings (Settings → Shop, 1C.2) ---

# Tenant columns and `Tenant.settings` keys the owner may change. Everything else (slug, status)
# belongs to the platform.
SHOP_FIELDS = frozenset({"name", "legal_name", "pan_vat_no", "phone", "address"})
BILL_SETTINGS = frozenset(
    {
        "vat_mode",
        "vat_rate_bp",
        "bill_prefix",
        "bill_footer",
        "purchase_vat_in_cost",
        "credit_overdue_days",
    }
)


@transaction.atomic
def update_shop(*, tenant: Tenant, user: User, changes: dict[str, Any]) -> Tenant:
    """Change the shop's details and bill settings. `changes` holds only what was sent.

    Rules: the bill prefix is fixed once a bill exists (S2), and VAT needs the shop's PAN, since a
    tax invoice must show it (2a).
    """
    unknown = set(changes) - SHOP_FIELDS - BILL_SETTINGS
    assert not unknown, unknown  # noqa: S101 (the serializer only passes known fields)
    shop: Tenant = Tenant.objects.select_for_update().get(pk=tenant.pk)
    current = shop_settings(shop)

    prefix = changes.get("bill_prefix", current.bill_prefix)
    if prefix != current.bill_prefix and bill_prefix_locked(shop):
        raise ProblemError(
            status_code=409,
            code="bill_prefix_locked",
            title="The bill prefix cannot change once a bill has been made",
        )
    vat_mode = changes.get("vat_mode", current.vat_mode)
    pan = changes.get("pan_vat_no", shop.pan_vat_no)
    if vat_mode != "none" and not pan:
        raise ProblemError(
            status_code=400, code="pan_required", title="Add the shop's PAN/VAT number to use VAT"
        )

    changed = sorted(
        key
        for key, value in changes.items()
        if value != (getattr(shop, key) if key in SHOP_FIELDS else getattr(current, key))
    )
    if not changed:
        return shop
    for key in changed:
        if key in SHOP_FIELDS:
            setattr(shop, key, changes[key])
        else:
            shop.settings = {**(shop.settings or {}), key: changes[key]}
    shop.save(update_fields=[*(SHOP_FIELDS & set(changed)), "settings", "updated_at"])
    audit(tenant=shop, actor=user, action=AuditLog.Action.SHOP_UPDATED, fields=changed)
    return shop


def set_shop_logo(*, tenant: Tenant, user: User, upload: IO[bytes], size: int) -> Tenant:
    """Replace the logo with an uploaded picture, kept as one small WebP (transparency kept)."""
    prepared = prepare_photo(upload, size)  # same checks as product photos
    # A new random name each time, so browsers never show a cached old logo.
    name = default_storage.save(
        f"tenants/{tenant.pk}/logo/{uuid7()}.webp", ContentFile(prepared.thumb)
    )
    try:
        with transaction.atomic():
            shop: Tenant = Tenant.objects.select_for_update().get(pk=tenant.pk)
            old = shop.logo
            shop.logo = name
            shop.save(update_fields=["logo", "updated_at"])
            audit(tenant=shop, actor=user, action=AuditLog.Action.SHOP_LOGO_CHANGED)
    except Exception:
        default_storage.delete(name)  # the row was not saved, so the file must go too
        raise
    if old:
        transaction.on_commit(lambda: default_storage.delete(old))
    return shop


@transaction.atomic
def remove_shop_logo(*, tenant: Tenant, user: User) -> Tenant:
    """Back to the initials. The file goes once the change is committed."""
    shop: Tenant = Tenant.objects.select_for_update().get(pk=tenant.pk)
    old = shop.logo
    if not old:
        return shop
    shop.logo = ""
    shop.save(update_fields=["logo", "updated_at"])
    audit(tenant=shop, actor=user, action=AuditLog.Action.SHOP_LOGO_REMOVED)
    transaction.on_commit(lambda: default_storage.delete(old))
    return shop
