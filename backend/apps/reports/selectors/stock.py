"""R4 slow movers and R5 stock value: today's stock, counted as Home counts it.

Stock is what is on hand now in active designs, pieces above zero only (a level below zero is a
sale beyond recorded stock, P8, and has no value). Costs are today's (Q3: the latest cost replaces
the last), so there is no value "as on" a past day.
"""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any, Literal

from django.db.models import Max, QuerySet, Sum
from django.utils import timezone

from apps.core.bsdate import NEPAL
from apps.inventory.models import StockLevel
from apps.sales.models import SaleLine
from apps.tenancy.models import Tenant

StockGroup = Literal["product", "size", "colour", "category"]
SLOW_CHOICES = (30, 60, 90)

LEVEL_FIELDS = (
    "variant_id",
    "variant__product_id",
    "variant__product__name",
    "variant__product__name_ne",
    "variant__product__code",
    "variant__product__category__name",
    "variant__product__category__name_ne",
    "variant__product__created_at",
    "variant__size",
    "variant__colour",
    "variant__cost_npr",
    "variant__price_npr",
)


def in_stock(tenant: Tenant) -> QuerySet[StockLevel]:
    """Pieces on hand in active designs, as Home counts the stock."""
    return StockLevel.objects.for_tenant(tenant).filter(
        on_hand__gt=0, variant__is_active=True, variant__product__is_active=True
    )


def sold_since(tenant: Tenant, since: datetime) -> QuerySet[SaleLine]:
    """Lines of bills made since then and not cancelled: a cancelled bill sold nothing (Q14)."""
    return SaleLine.objects.for_tenant(tenant).filter(
        sale__billed_at__gte=since, sale__cancelled_at=None
    )


def slow_levels(tenant: Tenant, since: datetime) -> QuerySet[StockLevel]:
    """In stock, nothing sold since then; a design added since then has not had its chance yet."""
    return (
        in_stock(tenant)
        .filter(variant__product__created_at__lt=since)
        .exclude(variant__product_id__in=sold_since(tenant, since).values("variant__product_id"))
    )


@dataclass(frozen=True)
class StockPart:
    """A size and colour of a design, in the design's row."""

    size: str
    colour: str
    on_hand: int


@dataclass
class _Sum:
    on_hand: int = 0
    cost_npr: int = 0  # of the pieces whose cost is known
    price_npr: int = 0
    no_cost_qty: int = 0
    parts: list[StockPart] = field(default_factory=list)

    def add(self, row: dict[str, Any]) -> None:
        qty = row["on_hand"]
        self.on_hand += qty
        self.price_npr += qty * row["variant__price_npr"]
        if row["variant__cost_npr"] is None:
            self.no_cost_qty += qty
        else:
            self.cost_npr += qty * row["variant__cost_npr"]


def _levels(levels: QuerySet[StockLevel]) -> list[dict[str, Any]]:
    """One row per size and colour, its pieces summed over the outlets."""
    return list(levels.values(*LEVEL_FIELDS).annotate(on_hand=Sum("on_hand")))


def _parts(rows: list[dict[str, Any]]) -> list[StockPart]:
    return sorted(
        (StockPart(r["variant__size"], r["variant__colour"], r["on_hand"]) for r in rows),
        key=lambda p: (-p.on_hand, p.size, p.colour),
    )


def _nepal_day(instant: datetime) -> date:
    return instant.astimezone(NEPAL).date()


# R4


@dataclass(frozen=True)
class SlowRow:
    key: str  # the design's id; "" for the total
    name: str
    name_ne: str
    code: str
    category: str
    category_ne: str
    on_hand: int
    last_sold: date | None  # Nepal day of the last bill not cancelled; None if never sold
    added: date | None  # Nepal day the design was added
    days: int  # since it last sold, or since it was added if it never sold
    value_npr: int | None  # at cost, pieces with a known cost; None without cost_price.view
    no_cost_qty: int  # pieces with no cost recorded: left out of the value
    parts: list[StockPart]


@dataclass(frozen=True)
class SlowMovers:
    days: int
    rows: list[SlowRow]
    total: SlowRow


def slow_movers(tenant: Tenant, days: int, *, show_cost: bool) -> SlowMovers:
    """R4: designs in stock that sold nothing in the last `days` days, the longest unsold first."""
    now = timezone.now()
    today = _nepal_day(now)
    levels = _levels(slow_levels(tenant, now - timedelta(days=days)))
    by_design: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in levels:
        by_design[str(r["variant__product_id"])].append(r)
    last_sold = {
        str(r["variant__product_id"]): r["last"]
        for r in SaleLine.objects.for_tenant(tenant)
        .filter(sale__cancelled_at=None, variant__product_id__in=list(by_design))
        .values("variant__product_id")
        .annotate(last=Max("sale__billed_at"))
    }

    total = _Sum()
    rows = []
    for key, found in by_design.items():
        s = _Sum()
        for r in found:
            s.add(r)
            total.add(r)
        first = found[0]
        sold = last_sold.get(key)
        sold_day = _nepal_day(sold) if sold else None
        added = _nepal_day(first["variant__product__created_at"])
        rows.append(
            SlowRow(
                key=key,
                name=first["variant__product__name"],
                name_ne=first["variant__product__name_ne"],
                code=first["variant__product__code"],
                category=first["variant__product__category__name"] or "",
                category_ne=first["variant__product__category__name_ne"] or "",
                on_hand=s.on_hand,
                last_sold=sold_day,
                added=added,
                days=(today - (sold_day or added)).days,
                value_npr=s.cost_npr if show_cost else None,
                no_cost_qty=s.no_cost_qty,
                parts=_parts(found),
            )
        )
    rows.sort(key=lambda r: (-r.days, -r.on_hand, r.name))
    return SlowMovers(
        days=days,
        rows=rows,
        total=SlowRow(
            key="",
            name="",
            name_ne="",
            code="",
            category="",
            category_ne="",
            on_hand=total.on_hand,
            last_sold=None,
            added=None,
            days=0,
            value_npr=total.cost_npr if show_cost else None,
            no_cost_qty=total.no_cost_qty,
            parts=[],
        ),
    )


# R5


@dataclass(frozen=True)
class StockRow:
    key: str  # the design's id, the size, the colour or the category; "" for none
    name: str
    name_ne: str
    code: str  # a design's code; "" for the other groups
    category: str  # a design's category
    on_hand: int
    cost_npr: int  # value at cost, of the pieces whose cost is known
    price_npr: int  # value at selling price
    share_percent: int  # of the stock's value at cost
    no_cost_qty: int  # pieces with no cost recorded: left out of the value at cost
    parts: list[StockPart]  # a design's sizes and colours, most pieces first; empty otherwise


@dataclass(frozen=True)
class StockValue:
    rows: list[StockRow]
    total: StockRow


def stock_value(tenant: Tenant, group: StockGroup) -> StockValue:
    """R5: today's stock at cost and at selling price, per design, size, colour or category.
    Only for those who may see cost prices (the view refuses the others)."""
    grouped: dict[str, tuple[tuple[str, str, str, str], _Sum, list[dict[str, Any]]]] = {}
    total = _Sum()
    for r in _levels(in_stock(tenant)):
        category = r["variant__product__category__name"] or ""
        if group == "product":
            key = str(r["variant__product_id"])
            names = (
                r["variant__product__name"],
                r["variant__product__name_ne"],
                r["variant__product__code"],
                category,
            )
        elif group == "category":
            key = category
            names = (category, r["variant__product__category__name_ne"] or "", "", "")
        else:
            key = r["variant__size"] if group == "size" else r["variant__colour"]
            names = (key, "", "", "")
        if key not in grouped:
            grouped[key] = (names, _Sum(), [])
        grouped[key][1].add(r)
        grouped[key][2].append(r)
        total.add(r)

    def row(
        key: str, names: tuple[str, str, str, str], s: _Sum, parts: list[StockPart]
    ) -> StockRow:
        return StockRow(
            key=key,
            name=names[0],
            name_ne=names[1],
            code=names[2],
            category=names[3],
            on_hand=s.on_hand,
            cost_npr=s.cost_npr,
            price_npr=s.price_npr,
            share_percent=_percent(s.cost_npr, total.cost_npr),
            no_cost_qty=s.no_cost_qty,
            parts=parts,
        )

    rows = [
        row(key, names, s, _parts(found) if group == "product" else [])
        for key, (names, s, found) in grouped.items()
    ]
    rows.sort(key=lambda r: (-r.cost_npr, -r.price_npr, r.name))
    return StockValue(rows=rows, total=row("", ("", "", "", ""), total, []))


def _percent(part: int, whole: int) -> int:
    """Rounded half up, as money is (ADR 0009)."""
    return (200 * part + whole) // (2 * whole) if whole > 0 else 0
