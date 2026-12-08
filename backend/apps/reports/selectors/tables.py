"""Reports (plan §12.7.11, 2E): the figures behind Home, line by line, for a chosen period.

Counted as Home and Day close count (Q14): money from bills made in the period, less money given
back in the period. A day or month never changes once it is over, except its number of bills: a
bill cancelled later no longer counts as a bill on its own day (as on Home), while its money comes
off the day of the cancel.
"""

from collections import defaultdict
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Literal

from django.db.models import Count, Q, QuerySet, Sum
from django.db.models.functions import TruncDate

from apps.core.bsdate import NEPAL, to_bs
from apps.parties.models import CustomerPayment, PaymentMethod
from apps.sales.models import Payment, Refund, Sale, SaleReturn
from apps.tenancy.models import Tenant

from .flows import Flow, item_flows
from .home import _round_half_up, _window

By = Literal["day", "month"]
Calendar = Literal["bs", "ad"]


@dataclass(frozen=True)
class Span:
    """A row's days: one day, or a month (cut to the period at either end)."""

    first_day: date
    last_day: date


def spans(first_day: date, last_day: date, by: By, calendar: Calendar) -> list[Span]:
    days = [first_day + timedelta(days=n) for n in range((last_day - first_day).days + 1)]
    if by == "day":
        return [Span(d, d) for d in days]
    months: dict[tuple[int, int], list[date]] = {}
    for d in days:
        bs = to_bs(d)
        months.setdefault(
            (bs.year, bs.month) if calendar == "bs" else (d.year, d.month), []
        ).append(d)
    return [Span(ds[0], ds[-1]) for ds in months.values()]


def _per_day(rows: QuerySet[Any], instant: str, **sums: Any) -> dict[date, dict[str, int]]:
    """Sums per Nepal day of `instant`."""
    found: dict[date, dict[str, int]] = {}
    for row in rows.annotate(day=TruncDate(instant, tzinfo=NEPAL)).values("day").annotate(**sums):
        found[row["day"]] = {k: row[k] or 0 for k in sums}
    return found


def _per_day_and(
    rows: QuerySet[Any], instant: str, by: str, total: str
) -> dict[date, dict[str, int]]:
    """Sums of `total` per Nepal day of `instant` and value of `by` (a payment method)."""
    found: dict[date, dict[str, int]] = defaultdict(dict)
    for row in (
        rows.annotate(day=TruncDate(instant, tzinfo=NEPAL))
        .values("day", by)
        .annotate(total=Sum(total))
    ):
        found[row["day"]][row[by]] = row["total"] or 0
    return found


def _fold(
    spans_: list[Span], sources: Iterable[dict[date, dict[str, int]]]
) -> list[tuple[Span, dict[str, int]]]:
    """Adds each source's daily sums into the rows: `"2.vat"` is source 2's `vat`."""
    row_of = {
        span.first_day + timedelta(days=n): i
        for i, span in enumerate(spans_)
        for n in range((span.last_day - span.first_day).days + 1)
    }
    sums: list[dict[str, int]] = [defaultdict(int) for _ in spans_]
    for number, source in enumerate(sources):
        for day, values in source.items():
            for key, value in values.items():
                sums[row_of[day]][f"{number}.{key}"] += value
    return list(zip(spans_, sums, strict=True))


@dataclass(frozen=True)
class Table[Row]:
    rows: list[Row]
    total: Row  # the whole period, worked out on the server like each row


def _table[Row](
    row: Callable[[Span, dict[str, int]], Row],
    spans_: list[Span],
    sources: Sequence[dict[date, dict[str, int]]],
) -> Table[Row]:
    whole = Span(spans_[0].first_day, spans_[-1].last_day)
    return Table(
        rows=[row(span, sums) for span, sums in _fold(spans_, sources)],
        total=row(*_fold([whole], sources)[0]),
    )


# R1 ---------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class SalesRow:
    first_day: date
    last_day: date
    bills: int  # made and not cancelled
    sales_npr: int  # bills made, cancelled later or not
    discount_npr: int  # on those bills
    given_back_npr: int  # returns, cancels, items taken back in an exchange: in the period
    net_sales_npr: int  # sales less given back: Home's sales
    vat_npr: int  # in the net sales
    average_bill_npr: int


def sales_summary(
    tenant: Tenant, first_day: date, last_day: date, by: By, calendar: Calendar
) -> Table[SalesRow]:
    start, end = _window(first_day, last_day)
    bills = Sale.objects.for_tenant(tenant).filter(billed_at__gte=start, billed_at__lt=end)
    kept = ~Q(status=Sale.Status.CANCELLED)
    made = _per_day(
        bills,
        "billed_at",
        bills=Count("id", filter=kept),
        kept=Sum("total_npr", filter=kept),
        sales=Sum("total_npr"),
        discount=Sum("discount_npr"),
        vat=Sum("vat_npr"),
    )
    refunds = Refund.objects.for_tenant(tenant).filter(created_at__gte=start, created_at__lt=end)
    given_back = _per_day(refunds, "created_at", back=Sum("amount_npr"))
    # VAT leaves with what comes back: returns, and bills cancelled (never one with a return).
    returned_vat = _per_day(
        SaleReturn.objects.for_tenant(tenant).filter(created_at__gte=start, created_at__lt=end),
        "created_at",
        vat=Sum("vat_npr"),
    )
    cancelled = Sale.objects.for_tenant(tenant).filter(
        cancelled_at__gte=start, cancelled_at__lt=end
    )
    cancelled_vat = _per_day(cancelled, "cancelled_at", vat=Sum("vat_npr"))

    def row(span: Span, s: dict[str, int]) -> SalesRow:
        return SalesRow(
            first_day=span.first_day,
            last_day=span.last_day,
            bills=s["0.bills"],
            sales_npr=s["0.sales"],
            discount_npr=s["0.discount"],
            given_back_npr=s["1.back"],
            net_sales_npr=s["0.sales"] - s["1.back"],
            vat_npr=s["0.vat"] - s["2.vat"] - s["3.vat"],
            average_bill_npr=_round_half_up(s["0.kept"], s["0.bills"]),
        )

    sources = (made, given_back, returned_vat, cancelled_vat)
    return _table(row, spans(first_day, last_day, by, calendar), sources)


# R3 ---------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class PaymentsRow:
    first_day: date
    last_day: date
    cash_npr: int  # paid in cash on bills made in the period
    qr_npr: int
    credit_npr: int  # left on credit by those bills, less credit taken off by returns and cancels
    given_back_cash_npr: int
    given_back_qr_npr: int
    received_cash_npr: int  # credit paid back (payments entered wrongly and reversed left out)
    received_qr_npr: int
    received_bank_npr: int
    money_in_npr: int  # cash and QR from bills less given back, plus credit paid back


def payments(
    tenant: Tenant, first_day: date, last_day: date, by: By, calendar: Calendar
) -> Table[PaymentsRow]:
    start, end = _window(first_day, last_day)
    paid = _per_day_and(
        Payment.objects.for_tenant(tenant).filter(
            sale__billed_at__gte=start, sale__billed_at__lt=end
        ),
        "sale__billed_at",
        "method",
        "amount_npr",
    )
    back = _per_day_and(
        Refund.objects.for_tenant(tenant).filter(created_at__gte=start, created_at__lt=end),
        "created_at",
        "method",
        "amount_npr",
    )
    received = _per_day_and(
        CustomerPayment.objects.for_tenant(tenant).filter(
            received_at__gte=start, received_at__lt=end, reversed_at=None
        ),
        "received_at",
        "method",
        "amount_npr",
    )
    cash, qr, credit = Payment.Method.CASH, Payment.Method.QR_STATIC, Payment.Method.CREDIT

    def row(span: Span, s: dict[str, int]) -> PaymentsRow:
        got = [s[f"2.{m}"] for m in (PaymentMethod.CASH, PaymentMethod.QR, PaymentMethod.BANK)]
        cash_in = s[f"0.{cash}"] - s[f"1.{cash}"]
        qr_in = s[f"0.{qr}"] - s[f"1.{qr}"]
        return PaymentsRow(
            first_day=span.first_day,
            last_day=span.last_day,
            cash_npr=s[f"0.{cash}"],
            qr_npr=s[f"0.{qr}"],
            credit_npr=s[f"0.{credit}"] - s[f"1.{credit}"],
            given_back_cash_npr=s[f"1.{cash}"],
            given_back_qr_npr=s[f"1.{qr}"],
            received_cash_npr=got[0],
            received_qr_npr=got[1],
            received_bank_npr=got[2],
            money_in_npr=cash_in + qr_in + sum(got),
        )

    return _table(row, spans(first_day, last_day, by, calendar), (paid, back, received))


# R2 ---------------------------------------------------------------------------------------------

Group = Literal["product", "size", "colour", "category"]


@dataclass(frozen=True)
class ItemPart:
    """A size and colour of a design, in the design's row."""

    size: str
    colour: str
    qty: int
    sales_npr: int


@dataclass(frozen=True)
class ItemsRow:
    key: str  # the design's id, the size, the colour or the category; "" for none
    name: str
    name_ne: str
    code: str  # a design's code; "" for the other groups
    category: str  # a design's category
    sold_qty: int
    back_qty: int
    qty: int  # sold less back
    sales_npr: int  # sold less back, with VAT
    share_percent: int  # of the period's net sales
    profit_npr: int | None  # None without cost_price.view
    no_cost_qty: int  # pieces left out of the profit: no cost recorded
    parts: list[ItemPart]  # a design's sizes and colours, most sold first; empty otherwise


def items(
    tenant: Tenant, first_day: date, last_day: date, group: Group, *, show_cost: bool
) -> Table[ItemsRow]:
    """R2: pieces and money per design, size, colour or category (Q14, as Home)."""
    flows = item_flows(tenant, *_window(first_day, last_day))
    grouped: dict[str, tuple[tuple[str, str, str, str], Flow]] = {}
    parts: dict[str, list[tuple[str, str, Flow]]] = defaultdict(list)
    for key, flow in flows.items():
        _, product_id, name, name_ne, code, category, category_ne, size, colour = key
        if group == "product":
            k, names = str(product_id), (name, name_ne, code, category or "")
            parts[k].append((size, colour, flow))
        elif group == "category":
            k, names = category or "", (category or "", category_ne or "", "", "")
        else:
            value = size if group == "size" else colour
            k, names = value, (value, "", "", "")
        if k not in grouped:
            grouped[k] = (names, Flow())
        grouped[k][1].add(flow)

    total = Flow()
    for _, flow in grouped.values():
        total.add(flow)

    def row(key: str, names: tuple[str, str, str, str], flow: Flow) -> ItemsRow:
        return ItemsRow(
            key=key,
            name=names[0],
            name_ne=names[1],
            code=names[2],
            category=names[3],
            sold_qty=flow.sold_qty,
            back_qty=flow.back_qty,
            qty=flow.qty,
            sales_npr=flow.sales_npr,
            share_percent=_round_half_up(100 * flow.sales_npr, total.sales_npr)
            if total.sales_npr > 0
            else 0,
            profit_npr=flow.profit_npr if show_cost else None,
            no_cost_qty=max(flow.no_cost_qty, 0),
            parts=[
                ItemPart(size, colour, f.qty, f.sales_npr)
                for size, colour, f in sorted(
                    parts.get(key, []), key=lambda p: (-p[2].qty, -p[2].sales_npr, p[0], p[1])
                )
            ],
        )

    rows = [row(k, names, flow) for k, (names, flow) in grouped.items()]
    rows.sort(key=lambda r: (-r.sales_npr, -r.qty, r.name))
    return Table(rows=rows, total=row("", ("", "", "", ""), total))
