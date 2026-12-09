"""A report as an Excel file (.xlsx), a sheet per table, with openpyxl.

Money stays a number (whole rupees) so it can be added up in Excel; the cell format only shows it
the Nepali way, 1,25,000. A totals row uses SUM formulas, so it stays right if the owner edits a
cell. The heading row is frozen and filterable.
"""

from dataclasses import dataclass, field
from io import BytesIO
from typing import Any, Literal

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

Kind = Literal["text", "date", "count", "money", "percent"]

# Up to 99,999 as usual; lakhs from 1,00,000; crores from 1,00,00,000 (Excel allows two conditions).
NPR_FORMAT = r"[>=10000000]#\,##\,##\,##0;[>=100000]#\,##\,##0;#,##0"
FORMATS: dict[Kind, str] = {
    "text": "@",
    "date": "yyyy-mm-dd",
    "count": "#,##0",
    "money": NPR_FORMAT,
    "percent": "0%",
}
WIDTHS: dict[Kind, int] = {"text": 22, "date": 12, "count": 9, "money": 14, "percent": 8}


@dataclass(frozen=True)
class Column:
    heading: str
    kind: Kind
    total: bool = False  # summed in the totals row
    width: int | None = None


@dataclass
class Sheet:
    name: str  # the tab: at most 31 characters
    title: str  # "Femina · Sales summary"
    lines: list[str]  # under the title: the period, when it was made
    columns: list[Column]
    rows: list[list[Any]] = field(default_factory=list)
    totals_label: str = ""  # empty: no totals row


def xlsx(*sheets: Sheet) -> bytes:
    """One workbook: a tab per sheet, in order."""
    book = Workbook()
    book.remove(book.worksheets[0])
    for sheet in sheets:
        _write(book, sheet)
    out = BytesIO()
    book.save(out)
    return out.getvalue()


def _write(book: Workbook, sheet: Sheet) -> None:
    ws = book.create_sheet(sheet.name[:31])
    ws.cell(row=1, column=1, value=sheet.title).font = Font(bold=True, size=14)
    for n, line in enumerate(sheet.lines, start=2):
        ws.cell(row=n, column=1, value=line)
    heading_row = len(sheet.lines) + 3  # a blank row between
    for n, column in enumerate(sheet.columns, start=1):
        ws.cell(row=heading_row, column=n, value=column.heading)
    rule = Border(bottom=Side(style="thin"))
    for n, column in enumerate(sheet.columns, start=1):
        cell = ws.cell(row=heading_row, column=n)
        cell.font = Font(bold=True)
        cell.fill = PatternFill("solid", fgColor="EEF2EF")
        cell.border = rule
        cell.alignment = Alignment(
            horizontal="left" if column.kind == "text" else "right", wrap_text=True
        )
        letter = get_column_letter(n)
        ws.column_dimensions[letter].width = column.width or WIDTHS[column.kind]

    first = heading_row + 1
    for r, row in enumerate(sheet.rows, start=first):
        for n, (column, value) in enumerate(zip(sheet.columns, row, strict=True), start=1):
            cell = ws.cell(row=r, column=n, value=value)
            if isinstance(value, str) and value.startswith("="):
                cell.data_type = "s"  # a name typed by someone is text, never a formula
            cell.number_format = FORMATS[column.kind]
    last = heading_row + len(sheet.rows)

    if sheet.totals_label and sheet.rows:
        totals = last + 1
        for n, column in enumerate(sheet.columns, start=1):
            cell = ws.cell(row=totals, column=n)
            if n == 1:
                cell.value = sheet.totals_label
            elif column.total:
                letter = get_column_letter(n)
                cell.value = f"=SUM({letter}{first}:{letter}{last})"
                cell.number_format = FORMATS[column.kind]
            cell.font = Font(bold=True)
            cell.border = Border(top=Side(style="thin"))

    ws.freeze_panes = ws.cell(row=heading_row + 1, column=1)
    ws.auto_filter.ref = f"A{heading_row}:{get_column_letter(len(sheet.columns))}{last}"
