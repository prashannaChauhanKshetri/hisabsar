"""The owner's figures (plan §12.7.10, 2A). Reads only: nothing here writes.

Money is counted the way the drawer sees it: what came in from bills made in the period, less what
was given back in the period (cancels, returns, the difference on an exchange). So a bill cancelled
today lowers today's sales, even if it was made last week, as it does in Day close. Days are Nepal
days, both ends included; a bill belongs to the day printed on it.
"""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID

from django.db.models import Count, F, Prefetch, Q, QuerySet, Sum
from django.db.models.functions import ExtractHour, TruncDate
from django.utils import timezone

from apps.core.bsdate import NEPAL, nepal_midnight
from apps.inventory.models import StockLevel
from apps.parties.selectors import CreditTotals, credit_totals
from apps.sales.models import Payment, Refund, Sale, SaleLine, SaleReturnLine
from apps.tenancy.models import Tenant

BEST_SELLERS = 5
LOW_STOCK = 6
TREND_DAYS = 7  # at least: one day alone says nothing about a trend
RECENT_BILLS = 5
TOP_OPTIONS = 6  # sizes, colours
SLOW_DAYS = 30  # in stock, and not sold for this long
SLOW_MOVERS = 6


@dataclass(frozen=True)
class Totals:
    sales_npr: int  # bills made, less money given back
    bills: int  # bills made and not cancelled
    average_bill_npr: int
    cash_npr: int
    qr_npr: int
    given_back_npr: int  # in cash or by QR (an exchange's credit is not money given back)


@dataclass(frozen=True)
class DayPoint:
    day: date
    sales_npr: int
    bills: int


@dataclass(frozen=True)
class BestSeller:
    variant_id: UUID
    product_id: UUID
    name: str
    name_ne: str
    code: str
    size: str
    colour: str
    qty: int  # sold, less brought back
    sales_npr: int


@dataclass(frozen=True)
class LowStock:
    variant_id: UUID
    product_id: UUID
    name: str
    name_ne: str
    code: str
    size: str
    colour: str
    on_hand: int
    low_stock_level: int


@dataclass(frozen=True)
class Group:
    """Items sold, less brought back, under one heading: a category, a size or a colour."""

    name: str
    name_ne: str
    qty: int
    sales_npr: int


@dataclass(frozen=True)
class HourPoint:
    hour: int  # 0-23, Nepal time
    bills: int
    sales_npr: int


@dataclass(frozen=True)
class SlowMover:
    product_id: UUID
    name: str
    name_ne: str
    code: str
    on_hand: int


@dataclass(frozen=True)
class Profit:
    """Sales without VAT, less what the items cost; only for those who may see cost prices."""

    profit_npr: int
    margin_percent: int  # of the sales whose cost is known
    unknown_cost_items: int  # sold items with no cost recorded: left out


@dataclass(frozen=True)
class StockFigures:
    units: int  # pieces in stock
    value_npr: int | None  # at cost; None when the user may not see cost prices


@dataclass(frozen=True)
class Dashboard:
    first_day: date
    last_day: date
    totals: Totals
    previous: Totals  # the same number of days just before, to compare
    trend: list[DayPoint]  # the period, or the 7 days ending on its last day if shorter
    best_sellers: list[BestSeller]
    low_stock: list[LowStock]
    low_stock_count: int
    recent_bills: list[Sale]
    categories: list[Group]
    sizes: list[Group]
    colours: list[Group]
    hours: list[HourPoint]
    slow_movers: list[SlowMover]
    slow_mover_count: int
    stock: StockFigures
    profit: Profit | None
    credit: CreditTotals | None  # what customers owe (2D); None without ledgers.view


def dashboard(
    tenant: Tenant,
    first_day: date,
    last_day: date,
    *,
    show_cost: bool = False,
    show_credit: bool = False,
) -> Dashboard:
    days = (last_day - first_day).days + 1
    before_last = first_day - timedelta(days=1)
    low = _low_stock(tenant)
    return Dashboard(
        first_day=first_day,
        last_day=last_day,
        totals=totals(tenant, first_day, last_day),
        previous=totals(tenant, before_last - timedelta(days=days - 1), before_last),
        trend=_trend(tenant, min(first_day, last_day - timedelta(days=TREND_DAYS - 1)), last_day),
        best_sellers=_best_sellers(tenant, first_day, last_day),
        low_stock=_low_stock_rows(list(low[:LOW_STOCK])),
        low_stock_count=low.count(),
        recent_bills=list(
            Sale.objects.for_tenant(tenant)
            .prefetch_related(Prefetch("payments", Payment.objects.for_tenant(tenant)))
            .order_by("-billed_at", "-id")[:RECENT_BILLS]
        ),
        categories=_groups(tenant, first_day, last_day, "variant__product__category"),
        sizes=_groups(tenant, first_day, last_day, "size")[:TOP_OPTIONS],
        colours=_groups(tenant, first_day, last_day, "colour")[:TOP_OPTIONS],
        hours=_hours(tenant, first_day, last_day),
        **_slow_movers(tenant),
        stock=_stock(tenant, show_cost=show_cost),
        profit=_profit(tenant, first_day, last_day) if show_cost else None,
        credit=credit_totals(tenant, *_window(first_day, last_day)) if show_credit else None,
    )


def _window(first_day: date, last_day: date) -> tuple[datetime, datetime]:
    return nepal_midnight(first_day), nepal_midnight(last_day + timedelta(days=1))


def _bills(tenant: Tenant, first_day: date, last_day: date) -> QuerySet[Sale]:
    start, end = _window(first_day, last_day)
    return Sale.objects.for_tenant(tenant).filter(billed_at__gte=start, billed_at__lt=end)


def _refunds(tenant: Tenant, first_day: date, last_day: date) -> QuerySet[Refund]:
    start, end = _window(first_day, last_day)
    return Refund.objects.for_tenant(tenant).filter(created_at__gte=start, created_at__lt=end)


def totals(tenant: Tenant, first_day: date, last_day: date) -> Totals:
    bills = _bills(tenant, first_day, last_day)
    made = bills.aggregate(
        all_npr=Sum("total_npr"),
        kept=Count("id", filter=~Q(status=Sale.Status.CANCELLED)),
        kept_npr=Sum("total_npr", filter=~Q(status=Sale.Status.CANCELLED)),
    )
    paid = _by_method(
        Payment.objects.for_tenant(tenant)
        .filter(sale__in=bills)
        .values("method")
        .annotate(total=Sum("amount_npr"))
    )
    back = _by_method(
        _refunds(tenant, first_day, last_day).values("method").annotate(total=Sum("amount_npr"))
    )
    kept = made["kept"]
    cash = paid.get(Payment.Method.CASH, 0) - back.get(Payment.Method.CASH, 0)
    qr = paid.get(Payment.Method.QR_STATIC, 0) - back.get(Payment.Method.QR_STATIC, 0)
    return Totals(
        sales_npr=(made["all_npr"] or 0) - sum(back.values()),
        bills=kept,
        average_bill_npr=_round_half_up(made["kept_npr"] or 0, kept),
        cash_npr=cash,
        qr_npr=qr,
        given_back_npr=back.get(Payment.Method.CASH, 0) + back.get(Payment.Method.QR_STATIC, 0),
    )


def _trend(tenant: Tenant, first_day: date, last_day: date) -> list[DayPoint]:
    made = {
        row["day"]: row
        for row in _bills(tenant, first_day, last_day)
        .annotate(day=TruncDate("billed_at", tzinfo=NEPAL))
        .values("day")
        .annotate(
            total=Sum("total_npr"),
            kept=Count("id", filter=~Q(status=Sale.Status.CANCELLED)),
        )
    }
    back = {
        row["day"]: row["total"] or 0
        for row in _refunds(tenant, first_day, last_day)
        .annotate(day=TruncDate("created_at", tzinfo=NEPAL))
        .values("day")
        .annotate(total=Sum("amount_npr"))
    }
    points = []
    for offset in range((last_day - first_day).days + 1):
        day = first_day + timedelta(days=offset)
        row = made.get(day, {})
        points.append(
            DayPoint(
                day=day,
                sales_npr=(row.get("total") or 0) - back.get(day, 0),
                bills=row.get("kept") or 0,
            )
        )
    return points


def _best_sellers(tenant: Tenant, first_day: date, last_day: date) -> list[BestSeller]:
    """By items sold in the period's bills, less those brought back from them (at any time)."""
    bills = _bills(tenant, first_day, last_day).exclude(status=Sale.Status.CANCELLED)
    sold = (
        SaleLine.objects.for_tenant(tenant)
        .filter(sale__in=bills)
        .values(
            "variant_id",
            "variant__product_id",
            "variant__product__name",
            "variant__product__name_ne",
            "variant__product__code",
            "variant__size",
            "variant__colour",
        )
        .annotate(qty=Sum("qty"), total=Sum("total_npr"))
    )
    returned: dict[UUID, tuple[int, int]] = defaultdict(lambda: (0, 0))
    for row in (
        SaleReturnLine.objects.for_tenant(tenant)
        .filter(sale_line__sale__in=bills)
        .values("sale_line__variant_id")
        .annotate(qty=Sum("qty"), total=Sum("total_npr"))
    ):
        returned[row["sale_line__variant_id"]] = (row["qty"] or 0, row["total"] or 0)
    sellers = []
    for row in sold:
        back_qty, back_npr = returned[row["variant_id"]]
        if row["qty"] - back_qty <= 0:
            continue
        sellers.append(
            BestSeller(
                variant_id=row["variant_id"],
                product_id=row["variant__product_id"],
                name=row["variant__product__name"],
                name_ne=row["variant__product__name_ne"],
                code=row["variant__product__code"],
                size=row["variant__size"],
                colour=row["variant__colour"],
                qty=row["qty"] - back_qty,
                sales_npr=row["total"] - back_npr,
            )
        )
    sellers.sort(key=lambda s: (-s.qty, -s.sales_npr, s.name, s.size, s.colour))
    return sellers[:BEST_SELLERS]


def _low_stock(tenant: Tenant) -> QuerySet[StockLevel]:
    """At or below the level the owner set (0 when not set: then only what has run out)."""
    return (
        StockLevel.objects.for_tenant(tenant)
        .select_related("variant__product")
        .filter(
            on_hand__lte=F("variant__low_stock_level"),
            variant__is_active=True,
            variant__product__is_active=True,
        )
        .order_by("on_hand", "variant__product__name", "variant__size", "variant__colour")
    )


def _low_stock_rows(levels: list[StockLevel]) -> list[LowStock]:
    return [
        LowStock(
            variant_id=level.variant_id,
            product_id=level.variant.product_id,
            name=level.variant.product.name,
            name_ne=level.variant.product.name_ne,
            code=level.variant.product.code,
            size=level.variant.size,
            colour=level.variant.colour,
            on_hand=level.on_hand,
            low_stock_level=level.variant.low_stock_level,
        )
        for level in levels
    ]


def _by_method(rows: Any) -> dict[str, int]:
    return {row["method"]: row["total"] or 0 for row in rows}


def _round_half_up(total: int, count: int) -> int:
    return (2 * total + count) // (2 * count) if count else 0


def _kept_lines(tenant: Tenant, first_day: date, last_day: date) -> QuerySet[SaleLine]:
    bills = _bills(tenant, first_day, last_day).exclude(status=Sale.Status.CANCELLED)
    return SaleLine.objects.for_tenant(tenant).filter(sale__in=bills)


def _returned_lines(tenant: Tenant, first_day: date, last_day: date) -> QuerySet[SaleReturnLine]:
    """Brought back (at any time) from the period's bills."""
    bills = _bills(tenant, first_day, last_day).exclude(status=Sale.Status.CANCELLED)
    return SaleReturnLine.objects.for_tenant(tenant).filter(sale_line__sale__in=bills)


def _groups(tenant: Tenant, first_day: date, last_day: date, by: str) -> list[Group]:
    """Sold less brought back, per category (`variant__product__category`), `size` or `colour`."""
    is_category = by.endswith("category")
    fields = (f"{by}__name", f"{by}__name_ne") if is_category else (by,)
    back = {
        tuple(row[f"sale_line__{f}"] for f in fields): (row["qty"] or 0, row["total"] or 0)
        for row in _returned_lines(tenant, first_day, last_day)
        .values(*(f"sale_line__{f}" for f in fields))
        .annotate(qty=Sum("qty"), total=Sum("total_npr"))
    }
    groups = []
    for row in (
        _kept_lines(tenant, first_day, last_day)
        .values(*fields)
        .annotate(qty=Sum("qty"), total=Sum("total_npr"))
    ):
        key = tuple(row[f] for f in fields)
        back_qty, back_npr = back.get(key, (0, 0))
        qty = row["qty"] - back_qty
        if qty <= 0 or (not is_category and not key[0]):  # items with no size or colour
            continue
        groups.append(
            Group(
                name=key[0] or "",  # "": no category
                name_ne=(key[1] if len(key) > 1 else "") or "",
                qty=qty,
                sales_npr=row["total"] - back_npr,
            )
        )
    groups.sort(key=lambda g: (-g.qty, -g.sales_npr, g.name))
    return groups


def _hours(tenant: Tenant, first_day: date, last_day: date) -> list[HourPoint]:
    """When bills are made, by the hour on the bill (Nepal time); only hours that had bills."""
    rows = (
        _bills(tenant, first_day, last_day)
        .exclude(status=Sale.Status.CANCELLED)
        .annotate(hour=ExtractHour("billed_at", tzinfo=NEPAL))
        .values("hour")
        .annotate(bills=Count("id"), total=Sum("total_npr"))
        .order_by("hour")
    )
    return [HourPoint(row["hour"], row["bills"], row["total"] or 0) for row in rows]


def _slow_movers(tenant: Tenant) -> dict[str, Any]:
    """Designs in stock that sold nothing in the last 30 days (new designs get 30 days first)."""
    since = timezone.now() - timedelta(days=SLOW_DAYS)
    sold = SaleLine.objects.for_tenant(tenant).filter(sale__billed_at__gte=since)
    rows = list(
        StockLevel.objects.for_tenant(tenant)
        .filter(
            on_hand__gt=0,
            variant__is_active=True,
            variant__product__is_active=True,
            variant__product__created_at__lt=since,
        )
        .exclude(variant__product_id__in=sold.values("variant__product_id"))
        .values(
            "variant__product_id",
            "variant__product__name",
            "variant__product__name_ne",
            "variant__product__code",
        )
        .annotate(on_hand=Sum("on_hand"))
        .order_by("-on_hand", "variant__product__name")
    )
    return {
        "slow_movers": [
            SlowMover(
                product_id=row["variant__product_id"],
                name=row["variant__product__name"],
                name_ne=row["variant__product__name_ne"],
                code=row["variant__product__code"],
                on_hand=row["on_hand"],
            )
            for row in rows[:SLOW_MOVERS]
        ],
        "slow_mover_count": len(rows),
    }


def _stock(tenant: Tenant, *, show_cost: bool) -> StockFigures:
    figures = (
        StockLevel.objects.for_tenant(tenant)
        .filter(on_hand__gt=0, variant__is_active=True, variant__product__is_active=True)
        .aggregate(
            units=Sum("on_hand"),
            value=Sum(F("on_hand") * F("variant__cost_npr")),
        )
    )
    return StockFigures(
        units=figures["units"] or 0,
        value_npr=(figures["value"] or 0) if show_cost else None,
    )


def _profit(tenant: Tenant, first_day: date, last_day: date) -> Profit:
    """On the period's bills, less items brought back from them. VAT is not the shop's money."""
    known = Q(unit_cost_npr__isnull=False)
    sold = _kept_lines(tenant, first_day, last_day).aggregate(
        net=Sum(F("total_npr") - F("vat_npr"), filter=known),
        cost=Sum(F("unit_cost_npr") * F("qty"), filter=known),
        unknown=Sum("qty", filter=~known),
    )
    back_known = Q(sale_line__unit_cost_npr__isnull=False)
    back = _returned_lines(tenant, first_day, last_day).aggregate(
        net=Sum(F("total_npr") - F("vat_npr"), filter=back_known),
        cost=Sum(F("sale_line__unit_cost_npr") * F("qty"), filter=back_known),
    )
    net = (sold["net"] or 0) - (back["net"] or 0)
    profit = net - ((sold["cost"] or 0) - (back["cost"] or 0))
    return Profit(
        profit_npr=profit,
        margin_percent=_round_half_up(100 * profit, net) if net > 0 else 0,
        unknown_cost_items=sold["unknown"] or 0,
    )
