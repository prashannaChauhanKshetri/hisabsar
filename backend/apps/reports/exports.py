"""Each report as an Excel file: the rows the screen shows, headings in the user's language.

Days and months are written twice: as text in the user's calendar (BS by default) and as AD dates,
so Excel can sort and filter them.
"""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, ClassVar, Literal

from django.utils import timezone

from apps.core.bsdate import NEPAL, day_label, month_label, to_bs
from apps.tenancy.models import Tenant

from .excel import Column, Kind, Sheet, xlsx
from .selectors.purchases import Purchases
from .selectors.stock import SlowMovers, SlowRow, StockGroup, StockPart, StockRow, StockValue
from .selectors.tables import By, Calendar, Group, ItemsRow, PaymentsRow, SalesRow

Language = Literal["en", "ne"]

WORDS: dict[str, tuple[str, str]] = {
    "sales-summary": ("Sales summary", "बिक्री सारांश"),
    "payments": ("Payment methods", "भुक्तानी विधि"),
    "items": ("Items sold", "बिकेका सामान"),
    "design": ("Design", "डिजाइन"),
    "code": ("Code", "कोड"),
    "category": ("Category", "वर्ग"),
    "size": ("Size", "साइज"),
    "colour": ("Colour", "रङ"),
    "parts": ("Sizes and colours", "साइज र रङ"),
    "sold_qty": ("Pieces sold", "बिकेका थान"),
    "back_qty": ("Pieces back", "फिर्ता थान"),
    "qty": ("Net pieces", "खुद थान"),
    "share": ("Share of sales", "बिक्रीमा हिस्सा"),
    "profit": ("Profit", "नाफा"),
    "no_cost": ("Pieces with no cost", "लागत नभएका थान"),
    "none": ("None", "छैन"),
    "purchases": ("Purchases by supplier", "सप्लायरअनुसार खरिद"),
    "supplier": ("Supplier", "सप्लायर"),
    "bills_in": ("Purchases", "खरिद"),
    "pieces": ("Pieces", "थान"),
    "before_vat": ("Before VAT", "भ्याटअघि"),
    "vat_amount": ("VAT", "भ्याट"),
    "purchase_total": ("Total", "जम्मा"),
    "paid": ("Paid in the period", "अवधिमा तिरेको"),
    "owed": ("Owed now", "अहिले तिर्न बाँकी"),
    "slow-movers": ("Slow movers", "ढिलो बिक्ने सामान"),
    "stock-value": ("Stock value", "स्टकको मूल्य"),
    "on_hand": ("Pieces in stock", "स्टकमा थान"),
    "last_sold": ("Last sold", "अन्तिम बिक्री"),
    "never": ("Never sold", "कहिल्यै बिकेन"),
    "added": ("Added", "थपिएको"),
    "days": ("Days without a sale", "नबिकेका दिन"),
    "value_cost": ("Value at cost", "लागत मूल्य"),
    "value_price": ("Value at selling price", "बिक्री मूल्य"),
    "share_value": ("Share of value", "मूल्यमा हिस्सा"),
    "as_on": ("As on {day}", "{day} को"),
    "not_sold": (
        "Nothing sold in the last {days} days, as on {day}",
        "पछिल्ला {days} दिनमा नबिकेका, {day} को",
    ),
    "day": ("Day", "दिन"),
    "month": ("Month", "महिना"),
    "date_ad": ("Date (AD)", "मिति (AD)"),
    "from_ad": ("From (AD)", "देखि (AD)"),
    "to_ad": ("To (AD)", "सम्म (AD)"),
    "bills": ("Bills", "बिल"),
    "sales": ("Sales", "बिक्री"),
    "discount": ("Discounts", "छुट"),
    "given_back": ("Returns and cancels", "फिर्ता र रद्द"),
    "net_sales": ("Net sales", "खुद बिक्री"),
    "vat": ("VAT in it", "यसमा भ्याट"),
    "average_bill": ("Average bill", "औसत बिल"),
    "cash": ("Cash", "नगद"),
    "qr": ("QR", "QR"),
    "credit": ("On credit", "उधारो"),
    "given_back_cash": ("Given back, cash", "फिर्ता, नगद"),
    "given_back_qr": ("Given back, QR", "फिर्ता, QR"),
    "received_cash": ("Credit received, cash", "उधारो असुली, नगद"),
    "received_qr": ("Credit received, QR", "उधारो असुली, QR"),
    "received_bank": ("Credit received, bank", "उधारो असुली, बैंक"),
    "money_in": ("Money in", "आएको रकम"),
    "total": ("Total", "जम्मा"),
    "period": ("{first} to {last}", "{first} देखि {last} सम्म"),
    "made": ("Made {at}", "बनाइएको: {at}"),
}


@dataclass(frozen=True)
class Export:
    report: str  # "sales-summary"
    tenant: Tenant
    first_day: date
    last_day: date
    by: By
    calendar: Calendar
    language: Language
    words: ClassVar[dict[str, tuple[str, str]]] = WORDS

    def word(self, key: str, **values: str) -> str:
        en, ne = self.words[key]
        return (ne if self.language == "ne" else en).format(**values)

    @property
    def filename(self) -> str:
        def bs(day: date) -> str:
            d = to_bs(day)
            return f"{d.year}-{d.month:02d}-{d.day:02d}"

        days = bs(self.first_day)
        if self.last_day != self.first_day:
            days += f"_{bs(self.last_day)}"
        return f"{self.tenant.slug}-{self.report}-{days}.xlsx"

    def sheet(
        self,
        columns: list[Column],
        rows: list[list[Any]],
        totals: bool = True,
        about: str | None = None,
    ) -> bytes:
        """`about` replaces the period line, for today's stock."""
        return xlsx(self.tab(self.report, columns, rows, totals, about))

    def tab(
        self,
        name: str,
        columns: list[Column],
        rows: list[list[Any]],
        totals: bool = True,
        about: str | None = None,
    ) -> Sheet:
        """One sheet of a file; `name` is a word, as the report's."""
        made = timezone.now().astimezone(NEPAL)
        return Sheet(
            name=self.word(name),
            title=f"{self.tenant.name} · {self.word(name)}",
            lines=[
                about
                or self.word(
                    "period",
                    first=day_label(self.first_day, self.calendar, self.language),
                    last=day_label(self.last_day, self.calendar, self.language),
                ),
                self.word("made", at=f"{self._day(made)} {made:%H:%M}"),
            ],
            columns=columns,
            rows=rows,
            totals_label=self.word("total") if totals else "",
        )

    def _day(self, instant: datetime) -> str:
        return day_label(instant.date(), self.calendar, self.language)

    # Rows by day or month: the label, then the AD day (or first and last day).

    def period_columns(self) -> list[Column]:
        if self.by == "day":
            return [
                Column(self.word("day"), "text", width=20),
                Column(self.word("date_ad"), "date"),
            ]
        return [
            Column(self.word("month"), "text", width=16),
            Column(self.word("from_ad"), "date"),
            Column(self.word("to_ad"), "date"),
        ]

    def period_cells(self, first_day: date, last_day: date) -> list[Any]:
        if self.by == "day":
            return [day_label(first_day, self.calendar, self.language), first_day]
        return [month_label(first_day, self.calendar, self.language), first_day, last_day]

    def column(self, key: str, kind: Kind, total: bool = True) -> Column:
        return Column(self.word(key), kind, total=total and kind in ("count", "money"))


def sales_summary(export: Export, rows: Sequence[SalesRow]) -> bytes:
    e = export
    columns = [
        *e.period_columns(),
        e.column("bills", "count"),
        e.column("sales", "money"),
        e.column("discount", "money"),
        e.column("given_back", "money"),
        e.column("net_sales", "money"),
        e.column("vat", "money"),
        e.column("average_bill", "money", total=False),
    ]
    return e.sheet(
        columns,
        [
            [
                *e.period_cells(r.first_day, r.last_day),
                r.bills,
                r.sales_npr,
                r.discount_npr,
                r.given_back_npr,
                r.net_sales_npr,
                r.vat_npr,
                r.average_bill_npr,
            ]
            for r in rows
        ],
    )


def payments(export: Export, rows: Sequence[PaymentsRow]) -> bytes:
    e = export
    keys = (
        "cash",
        "qr",
        "credit",
        "given_back_cash",
        "given_back_qr",
        "received_cash",
        "received_qr",
        "received_bank",
        "money_in",
    )
    return e.sheet(
        [*e.period_columns(), *(e.column(k, "money") for k in keys)],
        [
            [*e.period_cells(r.first_day, r.last_day), *(getattr(r, f"{k}_npr") for k in keys)]
            for r in rows
        ],
    )


def items(export: Export, rows: Sequence[ItemsRow], group: Group, show_cost: bool) -> bytes:
    e = export
    ne = e.language == "ne"

    def name(r: ItemsRow) -> str:
        return (r.name_ne if ne and r.name_ne else r.name) or e.word("none")

    heading = {"product": "design", "size": "size", "colour": "colour", "category": "category"}
    first = [Column(e.word(heading[group]), "text", width=32 if group == "product" else 20)]
    if group == "product":
        first += [
            Column(e.word("code"), "text", width=10),
            Column(e.word("category"), "text", width=14),
        ]
    figures = [
        e.column("sold_qty", "count"),
        e.column("back_qty", "count"),
        e.column("qty", "count"),
        e.column("net_sales", "money"),
        Column(e.word("share"), "percent"),
    ]
    if show_cost:
        figures += [e.column("profit", "money"), e.column("no_cost", "count")]
    if group == "product":
        figures.append(Column(e.word("parts"), "text", width=40))

    def cells(r: ItemsRow) -> list[Any]:
        found: list[Any] = [name(r)]
        if group == "product":
            found += [r.code, r.category]
        found += [r.sold_qty, r.back_qty, r.qty, r.sales_npr, r.share_percent / 100]
        if show_cost:
            found += [r.profit_npr, r.no_cost_qty]
        if group == "product":
            found.append(_parts((p.size, p.colour, p.qty) for p in r.parts))
        return found

    return e.sheet([*first, *figures], [cells(r) for r in rows])


def _parts(parts: Iterable[tuple[str, str, int]]) -> str:
    """ "M Maroon 3, L Maroon 1": a design's sizes and colours, with their pieces."""
    return ", ".join(
        f"{' '.join(x for x in (size, colour) if x)} {qty}".strip() for size, colour, qty in parts
    )


def _stock_parts(parts: Sequence[StockPart]) -> str:
    return _parts((p.size, p.colour, p.on_hand) for p in parts)


def slow_movers(export: Export, found: SlowMovers) -> bytes:
    e = export
    ne = e.language == "ne"
    show_cost = found.total.value_npr is not None
    columns = [
        Column(e.word("design"), "text", width=32),
        Column(e.word("code"), "text", width=10),
        Column(e.word("category"), "text", width=14),
        e.column("on_hand", "count"),
        Column(e.word("last_sold"), "text", width=20),
        Column(e.word("added"), "text", width=20),
        e.column("days", "count", total=False),
    ]
    if show_cost:
        columns += [e.column("value_cost", "money"), e.column("no_cost", "count")]
    columns.append(Column(e.word("parts"), "text", width=40))

    def day(d: date | None) -> str:
        return day_label(d, e.calendar, e.language) if d else e.word("never")

    def cells(r: SlowRow) -> list[Any]:
        found_: list[Any] = [
            r.name_ne if ne and r.name_ne else r.name,
            r.code,
            (r.category_ne if ne and r.category_ne else r.category) or e.word("none"),
            r.on_hand,
            day(r.last_sold),
            day(r.added),
            r.days,
        ]
        if show_cost:
            found_ += [r.value_npr, r.no_cost_qty]
        found_.append(_stock_parts(r.parts))
        return found_

    about = e.word(
        "not_sold", days=str(found.days), day=day_label(e.first_day, e.calendar, e.language)
    )
    return e.sheet(columns, [cells(r) for r in found.rows], about=about)


def stock_value(export: Export, found: StockValue, group: StockGroup) -> bytes:
    e = export
    ne = e.language == "ne"
    heading = {"product": "design", "size": "size", "colour": "colour", "category": "category"}
    columns = [Column(e.word(heading[group]), "text", width=32 if group == "product" else 20)]
    if group == "product":
        columns += [
            Column(e.word("code"), "text", width=10),
            Column(e.word("category"), "text", width=14),
        ]
    columns += [
        e.column("on_hand", "count"),
        e.column("value_cost", "money"),
        e.column("value_price", "money"),
        Column(e.word("share_value"), "percent"),
        e.column("no_cost", "count"),
    ]
    if group == "product":
        columns.append(Column(e.word("parts"), "text", width=40))

    def cells(r: StockRow) -> list[Any]:
        found_: list[Any] = [(r.name_ne if ne and r.name_ne else r.name) or e.word("none")]
        if group == "product":
            found_ += [r.code, r.category]
        found_ += [r.on_hand, r.cost_npr, r.price_npr, r.share_percent / 100, r.no_cost_qty]
        if group == "product":
            found_.append(_stock_parts(r.parts))
        return found_

    about = e.word("as_on", day=day_label(e.first_day, e.calendar, e.language))
    return e.sheet(columns, [cells(r) for r in found.rows], about=about)


def purchases(export: Export, found: Purchases) -> bytes:
    e = export
    keys = ("subtotal", "vat", "total", "paid", "owed")
    words = ("before_vat", "vat_amount", "purchase_total", "paid", "owed")
    return e.sheet(
        [
            Column(e.word("supplier"), "text", width=28),
            e.column("bills_in", "count"),
            e.column("pieces", "count"),
            *(e.column(w, "money") for w in words),
        ],
        [
            [r.name, r.purchases, r.pieces, *(getattr(r, f"{k}_npr") for k in keys)]
            for r in found.rows
        ],
    )
