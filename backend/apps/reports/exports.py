"""Each report as an Excel file: the rows the screen shows, headings in the user's language.

Days and months are written twice: as text in the user's calendar (BS by default) and as AD dates,
so Excel can sort and filter them.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, Literal

from django.utils import timezone

from apps.core.bsdate import NEPAL, day_label, month_label, to_bs
from apps.tenancy.models import Tenant

from .excel import Column, Kind, Sheet, xlsx
from .selectors.tables import By, Calendar, PaymentsRow, SalesRow

Language = Literal["en", "ne"]

WORDS: dict[str, tuple[str, str]] = {
    "sales-summary": ("Sales summary", "बिक्री सारांश"),
    "payments": ("Payment methods", "भुक्तानी विधि"),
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

    def word(self, key: str, **values: str) -> str:
        en, ne = WORDS[key]
        return (ne if self.language == "ne" else en).format(**values)

    @property
    def filename(self) -> str:
        def bs(day: date) -> str:
            d = to_bs(day)
            return f"{d.year}-{d.month:02d}-{d.day:02d}"

        return f"{self.tenant.slug}-{self.report}-{bs(self.first_day)}_{bs(self.last_day)}.xlsx"

    def sheet(self, columns: list[Column], rows: list[list[Any]], totals: bool = True) -> bytes:
        made = timezone.now().astimezone(NEPAL)
        return xlsx(
            Sheet(
                name=self.word(self.report),
                title=f"{self.tenant.name} · {self.word(self.report)}",
                lines=[
                    self.word(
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
