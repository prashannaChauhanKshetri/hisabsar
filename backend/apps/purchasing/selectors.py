"""Reading suppliers, purchases and statements (2C)."""

from datetime import date
from typing import Literal
from uuid import UUID

from django.db.models import Count, Max, Prefetch, Q, QuerySet, Sum, Value
from django.db.models.functions import Coalesce

from apps.tenancy.models import Tenant

from .models import Purchase, PurchaseLine, Supplier, SupplierLedgerEntry, SupplierPayment

SupplierShow = Literal["active", "owed", "all"]
SUPPLIER_FILTERS: tuple[SupplierShow, ...] = ("active", "owed", "all")


def suppliers(
    tenant: Tenant, *, search: str = "", show: SupplierShow = "active"
) -> QuerySet[Supplier]:
    """Suppliers, those owed most first, with when the shop last bought from each."""
    found: QuerySet[Supplier] = Supplier.objects.for_tenant(tenant).annotate(
        last_purchase_on=Max("purchases__billed_on", filter=Q(purchases__status="POSTED")),
        purchase_count=Count("purchases", filter=Q(purchases__status="POSTED")),
    )
    if show == "active":
        found = found.filter(is_active=True)
    elif show == "owed":
        found = found.exclude(balance_npr=0)
    if search:
        found = found.filter(Q(name__icontains=search) | Q(phone__icontains=search))
    return found.order_by("-balance_npr", "name", "id")


def supplier(tenant: Tenant, supplier_id: UUID) -> Supplier | None:
    found: Supplier | None = suppliers(tenant, show="all").filter(pk=supplier_id).first()
    return found


def ledger(tenant: Tenant, supplier_id: UUID) -> QuerySet[SupplierLedgerEntry]:
    """A supplier's statement, newest first, each line with the balance after it."""
    found: QuerySet[SupplierLedgerEntry] = (
        SupplierLedgerEntry.objects.for_tenant(tenant)
        .filter(supplier_id=supplier_id)
        .select_related("purchase", "payment", "created_by")
        .order_by("-id")
    )
    return found


def purchases(
    tenant: Tenant,
    *,
    supplier_id: UUID | None = None,
    search: str = "",
    first_day: date | None = None,
    last_day: date | None = None,
) -> QuerySet[Purchase]:
    """Purchases, newest bill first, with how many pieces each brought."""
    found: QuerySet[Purchase] = (
        Purchase.objects.for_tenant(tenant)
        .select_related("supplier", "created_by")
        .annotate(
            items=Count("lines"),
            pieces=Coalesce(Sum("lines__qty"), Value(0)),
        )
    )
    if supplier_id:
        found = found.filter(supplier_id=supplier_id)
    if search:
        found = found.filter(Q(ref_no__icontains=search) | Q(supplier__name__icontains=search))
    if first_day:
        found = found.filter(billed_on__gte=first_day)
    if last_day:
        found = found.filter(billed_on__lte=last_day)
    return found.order_by("-billed_on", "-id")


def purchase(tenant: Tenant, purchase_id: UUID) -> Purchase | None:
    """One purchase with its lines (as on the bill) and payments made with it."""
    lines = (
        PurchaseLine.objects.for_tenant(tenant)
        .select_related("variant__product")
        .order_by("variant__product__name", "variant__colour", "variant__size")
    )
    payments = SupplierPayment.objects.for_tenant(tenant).order_by("id")
    found: Purchase | None = (
        purchases(tenant)
        .select_related("cancelled_by")
        .prefetch_related(
            Prefetch("lines", queryset=lines), Prefetch("payments", queryset=payments)
        )
        .filter(pk=purchase_id)
        .first()
    )
    return found
