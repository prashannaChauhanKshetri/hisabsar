"""Pieces and money per item over a period, counted the way the drawer counts (Q14).

Sold: the lines of bills made in the period, cancelled later or not. Back: pieces returned in the
period, and every piece of a bill cancelled in the period. So a piece brought back
in Mangsir from a Kartik bill lowers Mangsir, and Kartik never changes once it is over. Added up
over items, the money is the same as Home's sales: bills made less money given back.

Three grouped queries, whatever the number of bills or items; the caller groups further in Python.
"""

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from django.db.models import F, Q, QuerySet, Sum

from apps.sales.models import SaleLine, SaleReturnLine
from apps.tenancy.models import Tenant

# A variant and the names it is shown under: one key per item sold.
ITEM_FIELDS = (
    "variant_id",
    "variant__product_id",
    "variant__product__name",
    "variant__product__name_ne",
    "variant__product__code",
    "variant__product__category__name",
    "variant__product__category__name_ne",
    "variant__size",
    "variant__colour",
)


@dataclass
class Flow:
    """One item over the period. Money includes VAT; `net_known_npr` and `cost_npr` leave it out
    and cover only pieces whose cost was known when sold (for profit)."""

    sold_qty: int = 0
    sold_npr: int = 0
    back_qty: int = 0
    back_npr: int = 0
    net_known_npr: int = 0
    cost_npr: int = 0
    no_cost_qty: int = 0  # net pieces sold with no cost recorded

    @property
    def qty(self) -> int:
        return self.sold_qty - self.back_qty

    @property
    def sales_npr(self) -> int:
        return self.sold_npr - self.back_npr

    @property
    def profit_npr(self) -> int:
        return self.net_known_npr - self.cost_npr

    def add(self, other: "Flow") -> None:
        self.sold_qty += other.sold_qty
        self.sold_npr += other.sold_npr
        self.back_qty += other.back_qty
        self.back_npr += other.back_npr
        self.net_known_npr += other.net_known_npr
        self.cost_npr += other.cost_npr
        self.no_cost_qty += other.no_cost_qty


def item_flows(tenant: Tenant, start: datetime, end: datetime) -> dict[tuple[Any, ...], Flow]:
    """Per item (`ITEM_FIELDS`, in that order), between `start` and `end` (Nepal midnights)."""
    lines = SaleLine.objects.for_tenant(tenant)
    returned = SaleReturnLine.objects.for_tenant(tenant)
    flows: dict[tuple[Any, ...], Flow] = defaultdict(Flow)
    made = lines.filter(sale__billed_at__gte=start, sale__billed_at__lt=end)
    for key, row in _sums(made, ""):
        flows[key].sold_qty += row["pieces"]
        flows[key].sold_npr += row["total"]
        _known(flows[key], row, +1)
    # Back in the period: pieces returned, and whole bills cancelled. A bill with a return cannot
    # be cancelled, so the two never overlap.
    in_period = {"sale_return__created_at__gte": start, "sale_return__created_at__lt": end}
    cancelled = {"sale__cancelled_at__gte": start, "sale__cancelled_at__lt": end}
    for rows in (
        _sums(returned.filter(**in_period), "sale_line__"),
        _sums(lines.filter(**cancelled), ""),
    ):
        for key, row in rows:
            flows[key].back_qty += row["pieces"]
            flows[key].back_npr += row["total"]
            _known(flows[key], row, -1)
    return {key: flow for key, flow in flows.items() if flow.sold_qty or flow.back_qty}


def _sums(
    rows: QuerySet[SaleLine] | QuerySet[SaleReturnLine], prefix: str
) -> Iterable[tuple[tuple[Any, ...], dict[str, Any]]]:
    """Sums per item. Sale lines (`prefix` "") and return lines ("sale_line__") have the same
    amounts; the cost at the time of sale is always on the sale line."""
    cost = F(f"{prefix}unit_cost_npr")
    known = Q(**{f"{prefix}unit_cost_npr__isnull": False})
    grouped = rows.values(*(prefix + f for f in ITEM_FIELDS)).annotate(
        pieces=Sum("qty"),
        total=Sum("total_npr"),
        known_net=Sum(F("total_npr") - F("vat_npr"), filter=known),
        cost=Sum(cost * F("qty"), filter=known),
        no_cost=Sum("qty", filter=~known),
    )
    for row in grouped:
        yield tuple(row[prefix + f] for f in ITEM_FIELDS), row


def _known(flow: Flow, row: dict[str, Any], sign: int) -> None:
    flow.net_known_npr += sign * (row["known_net"] or 0)
    flow.cost_npr += sign * (row["cost"] or 0)
    flow.no_cost_qty += sign * (row["no_cost"] or 0)
