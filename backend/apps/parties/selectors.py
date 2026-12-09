"""Reading customers, what they owe and their statements (2D)."""

from dataclasses import dataclass
from datetime import datetime, timedelta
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
from django.db.models.expressions import Combinable
from django.db.models.functions import Coalesce, Greatest
from django.utils import timezone

from apps.sales.models import Sale
from apps.sales.shop_settings import shop_settings
from apps.tenancy.models import Tenant

from .models import Customer, CustomerLedgerEntry, CustomerPayment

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


def _overdue(tenant: Tenant) -> Combinable:
    return Greatest(F("balance_npr") - Coalesce(_recent_credit(tenant), Value(0)), Value(0))


def customers(
    tenant: Tenant, *, search: str = "", show: CustomerShow = "all"
) -> QuerySet[Customer]:
    """Customers, those who owe most first, with what is overdue and when they last bought."""
    found: QuerySet[Customer] = Customer.objects.for_tenant(tenant).annotate(
        overdue_npr=_overdue(tenant),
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


@dataclass(frozen=True)
class CreditTotals:
    owed_npr: int  # by every customer who owes; those paid ahead are left out
    overdue_npr: int
    customers_owing: int
    received_npr: int  # paid back in the period; reversed payments left out


def credit_totals(tenant: Tenant, start: datetime, end: datetime) -> CreditTotals:
    """What customers owe now, and what they paid back between `start` and `end` (Home)."""
    owing = (
        Customer.objects.for_tenant(tenant)
        .filter(balance_npr__gt=0)
        .annotate(overdue_npr=_overdue(tenant))
        .aggregate(owed=Sum("balance_npr"), overdue=Sum("overdue_npr"), count=Count("id"))
    )
    received = (
        CustomerPayment.objects.for_tenant(tenant)
        .filter(received_at__gte=start, received_at__lt=end, reversed_at=None)
        .aggregate(total=Sum("amount_npr"))
    )
    return CreditTotals(
        owed_npr=owing["owed"] or 0,
        overdue_npr=owing["overdue"] or 0,
        customers_owing=owing["count"],
        received_npr=received["total"] or 0,
    )
