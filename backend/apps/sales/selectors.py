"""Reads for selling: the counters a device can be, whether the bill series has started, the bills
already made, and the catalog a counter device keeps for selling offline."""

import json
from base64 import urlsafe_b64decode, urlsafe_b64encode
from dataclasses import dataclass, fields
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

from django.db.models import Prefetch, Q, QuerySet, Sum
from django.utils import timezone

from apps.catalog.models import Category, OptionValue, Product, Variant
from apps.core.bsdate import nepal_midnight
from apps.core.problems import ProblemError
from apps.inventory.models import StockLevel
from apps.parties.models import Customer
from apps.tenancy.models import Register, Tenant

from .models import BillSequence, Payment, Refund, Sale, SaleLine, SaleReturn


def bill_prefix_locked(tenant: Tenant) -> bool:
    """The prefix is part of every bill number, so it is fixed once the first bill exists (S2)."""
    return Sale.objects.for_tenant(tenant).exists()


def active_registers(tenant: Tenant) -> QuerySet[Register]:
    return (
        Register.objects.for_tenant(tenant)
        .filter(is_active=True)
        .select_related("outlet")
        .order_by("code")
    )


# --- Bills already made (1D.1) ---


def sales(
    tenant: Tenant,
    *,
    search: str = "",
    first_day: date | None = None,
    last_day: date | None = None,
    method: str | None = None,
    status: str | None = None,
) -> QuerySet[Sale]:
    """Bills with their item count, payments and seller: 3 queries however many bills (no N+1).

    Days are Nepal days, both included. `search` also finds a bill by the number on the customer's
    paper, when the bill was given another one later.
    """
    qs: QuerySet[Sale] = (
        Sale.objects.for_tenant(tenant)
        .select_related("created_by", "customer")
        .prefetch_related("payments", "returns")
        .annotate(item_count=Sum("lines__qty"))
    )
    if search:
        qs = qs.filter(Q(bill_no__icontains=search) | Q(printed_bill_no__icontains=search))
    if first_day:
        qs = qs.filter(billed_at__gte=nepal_midnight(first_day))
    if last_day:
        qs = qs.filter(billed_at__lt=nepal_midnight(last_day + timedelta(days=1)))
    if status:
        qs = qs.filter(status=status)
    if method:
        # Not a join: it would count each item once per payment.
        paid = Payment.objects.for_tenant(tenant).filter(method=method)
        qs = qs.filter(pk__in=paid.values("sale_id"))
    return qs


def sale(tenant: Tenant, sale_id: UUID) -> Sale | None:
    """One bill with its lines, or None if it is not in this shop."""
    lines = Prefetch(
        "lines",
        queryset=SaleLine.objects.for_tenant(tenant)
        .prefetch_related("returned")
        .order_by("position"),
    )
    returns = Prefetch(
        "returns",
        queryset=SaleReturn.objects.for_tenant(tenant)
        .select_related("created_by")
        .prefetch_related("lines", "refunds")
        .order_by("id"),
    )
    cancel_refunds = Prefetch(
        "refunds", queryset=Refund.objects.for_tenant(tenant).filter(sale_return=None)
    )
    found: Sale | None = (
        sales(tenant)
        .select_related("cancelled_by")
        .prefetch_related(None)  # the list's plain "returns" would clash with the full one
        .prefetch_related("payments", lines, returns, cancel_refunds)
        .filter(pk=sale_id)
        .first()
    )
    if found is not None:
        found.exchange_given_back = _exchange_given_back(tenant, found)  # type: ignore[attr-defined]
    return found


def _exchange_given_back(tenant: Tenant, sale: Sale) -> list[Refund]:
    """Bought with items brought back (ADR 0015): what the shop gave back when they were worth more
    than this bill. The return carries this bill's `client_uuid`."""
    if not any(p.method == Payment.Method.EXCHANGE for p in sale.payments.all()):
        return []  # the usual bill: no query
    return list(
        Refund.objects.for_tenant(tenant)
        .filter(sale_return__client_uuid=sale.client_uuid)
        .exclude(method=Payment.Method.EXCHANGE)
        .order_by("method")
    )


# --- GET /sync/pull: the device's copy of the catalog (plan §3, §8.4) ---

PULL_PAGE_SIZE = 500  # rows of each kind per page; ~8,000 variants (A11) take 16 pages
# Rows changed in the last few seconds wait for the next pull: a write still committing may carry
# an earlier time than one already visible, and the cursor must never step over it.
PULL_LAG = timedelta(seconds=5)
_START = (datetime.min.replace(tzinfo=UTC), UUID(int=0))

Position = tuple[datetime, UUID]


@dataclass(frozen=True)
class PullCursor:
    """Where each kind of row was left: (updated_at, id) of the last one sent."""

    categories: Position = _START
    options: Position = _START
    products: Position = _START
    variants: Position = _START
    stock: Position = _START
    customers: Position = _START  # 2D: a counter's older cursor has none, and starts again

    def encode(self) -> str:
        raw = {k: [ts.isoformat(), str(pk)] for k, (ts, pk) in self.__dict__.items()}
        return urlsafe_b64encode(json.dumps(raw).encode()).decode().rstrip("=")

    @classmethod
    def decode(cls, text: str | None) -> "PullCursor":
        """An empty cursor means "everything". A cursor that does not parse is refused."""
        if not text:
            return cls()
        try:
            raw = json.loads(urlsafe_b64decode(text + "=" * (-len(text) % 4)))
            positions = {
                field.name: (datetime.fromisoformat(raw[field.name][0]), UUID(raw[field.name][1]))
                for field in fields(cls)
                if field.name in raw
            }
        except (ValueError, KeyError, TypeError, IndexError):
            raise ProblemError(
                status_code=400, code="validation_error", title="The sync cursor is not valid"
            ) from None
        return cls(**positions)


@dataclass(frozen=True)
class PullPage:
    categories: list[Category]
    options: list[OptionValue]
    products: list[Product]
    variants: list[Variant]
    stock: list[StockLevel]
    customers: list[Customer]
    bill_sequences: list[BillSequence]
    cursor: PullCursor
    has_more: bool


def _changed_since(qs: QuerySet[Any], position: Position, until: datetime) -> list[Any]:
    ts, pk = position
    after = Q(updated_at__gt=ts) | Q(updated_at=ts, id__gt=pk)
    return list(
        qs.filter(after, updated_at__lte=until).order_by("updated_at", "id")[:PULL_PAGE_SIZE]
    )


def _next(rows: list[Any], position: Position) -> Position:
    return (rows[-1].updated_at, rows[-1].pk) if rows else position


def sync_pull(*, tenant: Tenant, register: Register, cursor: PullCursor) -> PullPage:
    """Everything the counter needs to sell offline that changed since `cursor`, in pages.

    Cost prices are left out: the device does not need them, and the server records the cost at
    the time of sale itself. Stock is the register's own outlet only.
    """
    until = timezone.now() - PULL_LAG
    categories = _changed_since(Category.objects.for_tenant(tenant), cursor.categories, until)
    options = _changed_since(OptionValue.objects.for_tenant(tenant), cursor.options, until)
    products = _changed_since(
        Product.objects.for_tenant(tenant).prefetch_related("photos"), cursor.products, until
    )
    variants = _changed_since(Variant.objects.for_tenant(tenant), cursor.variants, until)
    stock = _changed_since(
        StockLevel.objects.for_tenant(tenant).filter(outlet_id=register.outlet_id),
        cursor.stock,
        until,
    )
    customers = _changed_since(Customer.objects.for_tenant(tenant), cursor.customers, until)
    pages = (categories, options, products, variants, stock, customers)
    return PullPage(
        categories=categories,
        options=options,
        products=products,
        variants=variants,
        stock=stock,
        customers=customers,
        # The device takes the higher of its own counter and this, so a wiped device never
        # reuses a bill number the server has already seen.
        bill_sequences=list(BillSequence.objects.for_tenant(tenant).filter(register=register)),
        cursor=PullCursor(
            categories=_next(categories, cursor.categories),
            options=_next(options, cursor.options),
            products=_next(products, cursor.products),
            variants=_next(variants, cursor.variants),
            stock=_next(stock, cursor.stock),
            customers=_next(customers, cursor.customers),
        ),
        has_more=any(len(rows) == PULL_PAGE_SIZE for rows in pages),
    )
