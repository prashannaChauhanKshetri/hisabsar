"""Reading stock (2B): the list of items with what is on hand, and past stock counts."""

from dataclasses import dataclass
from typing import Literal

from django.db.models import (
    Count,
    F,
    IntegerField,
    OuterRef,
    Prefetch,
    Q,
    QuerySet,
    Subquery,
    Sum,
    Value,
)
from django.db.models.functions import Coalesce

from apps.catalog.models import OptionValue, Variant
from apps.tenancy.models import Tenant

from .models import StockCount, StockCountLine

StockFilter = Literal["all", "low", "out", "below"]
STOCK_FILTERS: tuple[StockFilter, ...] = ("all", "low", "out", "below")


def _on_hand() -> Coalesce:
    return Coalesce(Sum("stock_levels__on_hand"), Value(0), output_field=IntegerField())


def stock(
    tenant: Tenant,
    *,
    search: str = "",
    category_id: str | None = None,
    show: StockFilter = "all",
) -> QuerySet[Variant]:
    """Active items with `on_hand`, by design, then colour, then size in the shop's own size
    order (S, M, L… not alphabetical). `show`: low = at or below its level but not out; out = 0;
    below = less than 0 (sold beyond the books, P8)."""
    size_order = OptionValue.objects.for_tenant(tenant).filter(kind="size", value=OuterRef("size"))
    qs: QuerySet[Variant] = (
        Variant.objects.for_tenant(tenant)
        .filter(is_active=True, product__is_active=True)
        .select_related("product", "product__category")
        .annotate(
            on_hand=_on_hand(),
            size_order=Coalesce(Subquery(size_order.values("sort_order")[:1]), Value(999)),
        )
    )
    if search:
        qs = qs.filter(
            Q(product__name__icontains=search)
            | Q(product__name_ne__icontains=search)
            | Q(product__code__icontains=search)
            | Q(barcode=search)
        )
    if category_id:
        qs = qs.filter(product__category_id=category_id)
    # Q(): the annotation is not a model field, which the type checker cannot know.
    if show == "low":
        qs = qs.filter(Q(on_hand__gt=0) & Q(on_hand__lte=F("low_stock_level")))
    elif show == "out":
        qs = qs.filter(Q(on_hand=0))
    elif show == "below":
        qs = qs.filter(Q(on_hand__lt=0))
    return qs.order_by("product__name", "product__code", "colour", "size_order", "size", "id")


@dataclass(frozen=True)
class StockSummary:
    items: int  # active sizes and colours
    units: int  # pieces on hand (what is below zero does not count)
    low: int
    out: int
    below: int
    value_npr: int | None  # at cost; None for those who may not see cost prices


def summary(tenant: Tenant, *, show_cost: bool) -> StockSummary:
    rows = (
        Variant.objects.for_tenant(tenant)
        .filter(is_active=True, product__is_active=True)
        .annotate(on_hand=_on_hand())
        .aggregate(
            items=Count("id"),
            units=Sum("on_hand", filter=Q(on_hand__gt=0)),
            low=Count("id", filter=Q(on_hand__gt=0, on_hand__lte=F("low_stock_level"))),
            out=Count("id", filter=Q(on_hand=0)),
            below=Count("id", filter=Q(on_hand__lt=0)),
            value=Sum(F("on_hand") * F("cost_npr"), filter=Q(on_hand__gt=0)),
        )
    )
    return StockSummary(
        items=rows["items"],
        units=rows["units"] or 0,
        low=rows["low"],
        out=rows["out"],
        below=rows["below"],
        value_npr=(rows["value"] or 0) if show_cost else None,
    )


def counts(tenant: Tenant) -> QuerySet[StockCount]:
    """Past stock counts, newest first, with how many items and how far off they were."""
    found: QuerySet[StockCount] = (
        StockCount.objects.for_tenant(tenant)
        .select_related("created_by")
        .annotate(
            items=Count("lines"),
            counted=Coalesce(Sum("lines__counted_qty"), Value(0)),
            expected=Coalesce(Sum("lines__expected_qty"), Value(0)),
            changed=Count("lines", filter=~Q(lines__counted_qty=F("lines__expected_qty"))),
        )
        .order_by("-id")
    )
    return found


def count(tenant: Tenant, count_id: str) -> StockCount | None:
    """One count with its lines (items that were off first), or None if not in this shop."""
    lines = (
        StockCountLine.objects.for_tenant(tenant)
        .select_related("variant__product")
        .annotate(off=F("counted_qty") - F("expected_qty"))
        .order_by("variant__product__name", "variant__colour", "variant__size")
    )
    found: StockCount | None = (
        counts(tenant)
        .prefetch_related(Prefetch("lines", queryset=lines))
        .filter(pk=count_id)
        .first()
    )
    return found
