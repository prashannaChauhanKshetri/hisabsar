"""Reading customers, what they owe and their statements (2D)."""

from datetime import timedelta
from typing import Literal
from uuid import UUID

from django.db.models import (
    Count,
    F,
    IntegerField,
    Max,
    OuterRef,
    Q,
    QuerySet,
    Subquery,
    Sum,
    Value,
)
from django.db.models.functions import Coalesce, Greatest
from django.utils import timezone

from apps.sales.models import Sale
from apps.sales.shop_settings import shop_settings
from apps.tenancy.models import Tenant

from .models import Customer, CustomerLedgerEntry

CustomerShow = Literal["all", "owes", "overdue"]
CUSTOMER_FILTERS: tuple[CustomerShow, ...] = ("all", "owes", "overdue")


def _recent_credit(tenant: Tenant) -> Subquery:
    """Credit given in the last `credit_overdue_days` (Q13). Payments clear the oldest credit
    first, so what is owed beyond this is overdue."""
    since = timezone.now() - timedelta(days=shop_settings(tenant).credit_overdue_days)
    return Subquery(
        CustomerLedgerEntry.objects.for_tenant(tenant)
        .filter(customer=OuterRef("pk"), kind=CustomerLedgerEntry.Kind.CREDIT, created_at__gt=since)
        .values("customer")
        .annotate(total=Sum("amount_npr"))
        .values("total"),
        output_field=IntegerField(),
    )


def customers(
    tenant: Tenant, *, search: str = "", show: CustomerShow = "all"
) -> QuerySet[Customer]:
    """Customers, those who owe most first, with what is overdue and when they last bought."""
    found: QuerySet[Customer] = Customer.objects.for_tenant(tenant).annotate(
        overdue_npr=Greatest(
            F("balance_npr") - Coalesce(_recent_credit(tenant), Value(0)), Value(0)
        ),
        last_bill_at=Max("bills__billed_at", filter=Q(bills__status=Sale.Status.COMPLETED)),
        bill_count=Count("bills", filter=Q(bills__status=Sale.Status.COMPLETED)),
    )
    if show == "owes":
        found = found.filter(balance_npr__gt=0)
    elif show == "overdue":
        found = found.filter(**{"overdue_npr__gt": 0})  # an annotation: the stubs cannot see it
    if search:
        digits = "".join(ch for ch in search if ch.isdigit())
        match = Q(name__icontains=search)
        if digits:
            match |= Q(phone__contains=digits)
        found = found.filter(match)
    return found.order_by("-balance_npr", "name", "id")


def customer(tenant: Tenant, customer_id: UUID) -> Customer | None:
    found: Customer | None = customers(tenant).filter(pk=customer_id).first()
    return found


def ledger(tenant: Tenant, customer_id: UUID) -> QuerySet[CustomerLedgerEntry]:
    """A customer's statement, newest first, each line with the balance after it."""
    found: QuerySet[CustomerLedgerEntry] = (
        CustomerLedgerEntry.objects.for_tenant(tenant)
        .filter(customer_id=customer_id)
        .select_related("sale", "sale_return", "payment", "created_by")
        .order_by("-id")
    )
    return found


def bills(tenant: Tenant, customer_id: UUID) -> QuerySet[Sale]:
    """The bills that named this customer, newest first."""
    found: QuerySet[Sale] = (
        Sale.objects.for_tenant(tenant)
        .filter(customer_id=customer_id)
        .annotate(pieces=Coalesce(Sum("lines__qty"), Value(0)))
        .prefetch_related("payments")
        .order_by("-billed_at", "-id")
    )
    return found
