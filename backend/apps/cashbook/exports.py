"""The cash book and expenses as Excel files (2F), made as the reports' are."""

from typing import Any, ClassVar

from apps.core.bsdate import day_label
from apps.reports.excel import Column, xlsx
from apps.reports.exports import WORDS, Export

from .selectors import CashBook, Expenses

CASH_WORDS: dict[str, tuple[str, str]] = {
    "cash-book": ("Cash book", "नगद खाता"),
    "expenses": ("Expenses", "खर्च"),
    "supplier-payments": ("Paid to suppliers", "सप्लायरलाई तिरेको"),
    "counter": ("Counter", "काउन्टर"),
    "status": ("Day", "दिनको अवस्था"),
    "open": ("Open", "खुला"),
    "closed": ("Closed", "बन्द"),
    "float": ("Opening float", "सुरुको नगद"),
    "cash_sales": ("Cash on bills", "बिलको नगद"),
    "cash_refunds": ("Cash given back", "फिर्ता दिएको नगद"),
    "credit_cash": ("Credit received in cash", "नगदमा उधारो असुली"),
    "cash_in": ("Cash in", "नगद थपेको"),
    "cash_out": ("Cash out", "नगद झिकेको"),
    "drawer_expenses": ("Expenses from the drawer", "दराजबाट खर्च"),
    "expected": ("Expected", "हुनुपर्ने"),
    "counted": ("Counted", "गनेको"),
    "difference": ("Difference", "फरक"),
    "reason": ("Reason", "कारण"),
    "left": ("Left the drawer at close", "बन्द गर्दा दराजबाट गएको"),
    "date": ("Date", "मिति"),
    "method": ("Paid by", "भुक्तानी"),
    "amount": ("Amount", "रकम"),
    "note": ("Note", "टिप्पणी"),
    "what_for": ("What for", "केका लागि"),
    "paid_from": ("Paid from", "कहाँबाट तिरेको"),
    "by": ("Entered by", "प्रविष्ट गर्ने"),
    "reversed": ("Reversed", "उल्टाइएको"),
    "not_grouped": ("Not grouped", "समूह नभएको"),
    "DRAWER": ("Drawer", "दराज"),
    "BANK": ("Bank", "बैंक"),
    "QR": ("QR", "QR"),
    "OWNER": ("Owner's pocket", "साहुको खल्ती"),
    "CASH": ("Cash", "नगद"),
    "RENT": ("Rent", "भाडा"),
    "ELECTRICITY": ("Electricity", "बिजुली"),
    "STAFF": ("Staff", "कर्मचारी"),
    "TRANSPORT": ("Transport", "ढुवानी"),
    "TEA": ("Tea and snacks", "चिया-खाजा"),
    "SUPPLIES": ("Shop supplies", "पसलका सामान"),
    "OTHER": ("Other", "अन्य"),
}


class CashExport(Export):
    words: ClassVar[dict[str, tuple[str, str]]] = {**WORDS, **CASH_WORDS}


def cash_book(export: CashExport, found: CashBook) -> bytes:
    e = export
    money = ("cash_sales", "cash_refunds", "credit_cash", "cash_in", "cash_out", "drawer_expenses")
    book = e.tab(
        "cash-book",
        [
            Column(e.word("day"), "text", width=20),
            Column(e.word("date_ad"), "date"),
            Column(e.word("counter"), "text", width=10),
            Column(e.word("status"), "text", width=10),
            e.column("float", "money", total=False),
            *(e.column(w, "money") for w in money),
            e.column("expected", "money", total=False),
            e.column("counted", "money", total=False),
            e.column("difference", "money"),
            Column(e.word("reason"), "text", width=28),
            e.column("left", "money"),
        ],
        [
            [
                day_label(r.day, e.calendar, e.language),
                r.day,
                r.register_code,
                e.word("closed" if r.status == "CLOSED" else "open"),
                r.float_npr,
                r.cash_sales_npr,
                r.cash_refunds_npr,
                r.credit_received_cash_npr,
                r.cash_in_npr,
                r.cash_out_npr,
                r.expenses_npr,
                r.expected_cash_npr,
                r.counted_cash_npr,
                r.difference_npr,
                r.cash_reason,
                r.left_npr,
            ]
            for r in found.rows
        ],
    )
    paid = e.tab(
        "supplier-payments",
        [
            Column(e.word("day"), "text", width=20),
            Column(e.word("date_ad"), "date"),
            Column(e.word("supplier"), "text", width=28),
            Column(e.word("method"), "text", width=10),
            e.column("amount", "money"),
            Column(e.word("note"), "text", width=28),
        ],
        [
            [
                day_label(p.paid_on, e.calendar, e.language),
                p.paid_on,
                p.supplier,
                e.word(p.method),
                p.amount_npr,
                p.note,
            ]
            for p in found.supplier_payments
        ],
    )
    return xlsx(book, paid)


def expenses(export: CashExport, found: Expenses) -> bytes:
    """Every expense; a reversed one is listed with its reason and left out of the total."""
    e = export

    def cells(r: Any) -> list[Any]:
        reversed_ = r.reversed_at is not None
        return [
            day_label(r.day, e.calendar, e.language),
            r.day,
            e.word(r.what_for or "not_grouped"),
            e.word(r.paid_from),
            None if reversed_ else r.amount_npr,
            r.note,
            r.by,
            r.amount_npr if reversed_ else None,
            r.reverse_reason,
        ]

    return e.sheet(
        [
            Column(e.word("day"), "text", width=20),
            Column(e.word("date_ad"), "date"),
            Column(e.word("what_for"), "text", width=16),
            Column(e.word("paid_from"), "text", width=14),
            e.column("amount", "money"),
            Column(e.word("note"), "text", width=28),
            Column(e.word("by"), "text", width=16),
            e.column("reversed", "money", total=False),
            Column(e.word("reason"), "text", width=28),
        ],
        [cells(r) for r in reversed(found.rows)],
    )
