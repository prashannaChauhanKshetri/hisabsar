"""Reading a product file (1G): CSV or XLSX in, rows of cells out. No checks on what the cells mean
(that is services.plan_import), only on the file: its size, its format and its header row.

XLSX is read with openpyxl in read-only mode; openpyxl uses defusedxml when it is installed, which
refuses XML entity attacks. The sheets' unpacked size is checked first, against zip bombs.
"""

import csv
import io
import re
import zipfile
from dataclasses import dataclass
from typing import Literal

from openpyxl import Workbook, load_workbook

from apps.core.problems import ProblemError

MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_UNPACKED_BYTES = 60 * 1024 * 1024
MAX_ROWS = 10_000

Column = Literal[
    "code",
    "name",
    "name_ne",
    "category",
    "fabric",
    "size",
    "colour",
    "price",
    "cost",
    "stock",
    "barcode",
]
REQUIRED: tuple[Column, ...] = ("code", "name", "price")

# The template's headers, in its column order.
TEMPLATE_HEADERS: dict[Column, str] = {
    "code": "Design code",
    "name": "Name",
    "name_ne": "Nepali name",
    "category": "Category",
    "fabric": "Fabric",
    "size": "Size",
    "colour": "Colour",
    "price": "Price",
    "cost": "Cost",
    "stock": "Stock",
    "barcode": "Barcode",
}

# Headers as people write them, in English or Nepali, compared without case, spaces or punctuation.
_ALIASES: dict[Column, tuple[str, ...]] = {
    "code": ("design code", "code", "design", "डिजाइन कोड", "कोड"),
    "name": ("name", "product", "product name", "नाम"),
    "name_ne": ("nepali name", "name nepali", "name ne", "नेपाली नाम"),
    "category": ("category", "श्रेणी", "वर्ग"),
    "fabric": ("fabric", "कपडा"),
    "size": ("size", "साइज"),
    "colour": ("colour", "color", "रङ", "रंग"),
    "price": ("price", "selling price", "mrp", "मूल्य", "मोल"),
    "cost": ("cost", "cost price", "purchase price", "लागत", "खरिद मूल्य"),
    "stock": ("stock", "opening stock", "qty", "quantity", "स्टक", "मौज्दात", "संख्या"),
    "barcode": ("barcode", "बारकोड"),
}


def _key(header: str) -> str:
    return re.sub(r"[\s\W_]+", "", header.casefold())


_BY_KEY: dict[str, Column] = {_key(a): col for col, names in _ALIASES.items() for a in names}

Cell = str | int | float | None


@dataclass(frozen=True)
class Row:
    number: int  # as the spreadsheet shows it: the header is row 1
    cells: dict[Column, Cell]


@dataclass(frozen=True)
class ParsedFile:
    columns: frozenset[Column]
    rows: list[Row]
    ignored: list[str]  # headers that are not ours, left out


def _unreadable(title: str) -> ProblemError:
    return ProblemError(status_code=400, code="import_unreadable", title=title)


def _too_large() -> ProblemError:
    return ProblemError(
        status_code=413,
        code="import_too_large",
        title=f"Up to {MAX_ROWS:,} rows and 5 MB in one file",
    )


def read_file(name: str, data: bytes) -> ParsedFile:
    """The file's rows, header matched to our columns. Empty rows are left out."""
    if len(data) > MAX_FILE_BYTES:
        raise _too_large()
    lower = name.casefold()
    if lower.endswith(".xlsx"):
        table = _xlsx(data)
    elif lower.endswith((".csv", ".txt")):
        table = _csv(data)
    else:
        raise _unreadable("Use an .xlsx or .csv file")
    return _with_header(table)


def _csv(data: bytes) -> list[list[Cell]]:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise _unreadable("Save the CSV as UTF-8 (Excel: “CSV UTF-8”)") from exc
    first = text.split("\n", 1)[0]
    delimiter = max((",", ";", "\t"), key=first.count)
    table: list[list[Cell]] = []
    for line in csv.reader(io.StringIO(text), delimiter=delimiter):
        table.append(list(line))
        if len(table) > MAX_ROWS + 1:
            raise _too_large()
    return table


def _xlsx(data: bytes) -> list[list[Cell]]:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            if sum(info.file_size for info in archive.infolist()) > MAX_UNPACKED_BYTES:
                raise _too_large()
        # data_only: a formula is read as the value Excel saved with it.
        book = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except (zipfile.BadZipFile, KeyError, ValueError, OSError) as exc:
        raise _unreadable("This is not an Excel file Hisabsar can read") from exc
    try:
        sheet = book.worksheets[0]
        table: list[list[Cell]] = []
        for values in sheet.iter_rows(values_only=True):
            table.append([_cell(v) for v in values])
            if len(table) > MAX_ROWS + 1:
                raise _too_large()
        return table
    finally:
        book.close()


def _cell(value: object) -> Cell:
    if value is None or (isinstance(value, (str, int, float)) and not isinstance(value, bool)):
        return value
    return str(value)  # dates and the like: their text, which the checks will refuse


def _blank(cell: Cell) -> bool:
    return cell is None or (isinstance(cell, str) and not cell.strip())


def _with_header(table: list[list[Cell]]) -> ParsedFile:
    # The header is the first row that is not empty.
    start = next((i for i, row in enumerate(table) if not all(_blank(c) for c in row)), None)
    if start is None:
        raise _unreadable("The file is empty")
    header = table[start]
    positions: dict[Column, int] = {}
    ignored: list[str] = []
    for i, title in enumerate(header):
        if _blank(title):
            continue
        column = _BY_KEY.get(_key(str(title)))
        if column is None or column in positions:
            ignored.append(str(title).strip())
        else:
            positions[column] = i
    rows = [
        Row(
            number=start + 1 + offset + 1,
            cells={col: (cells[i] if i < len(cells) else None) for col, i in positions.items()},
        )
        for offset, cells in enumerate(table[start + 1 :])
        if not all(_blank(c) for c in cells)
    ]
    return ParsedFile(columns=frozenset(positions), rows=rows, ignored=ignored)


EXAMPLES: list[list[Cell]] = [
    ["A-12", "Cotton kurtha", "सुती कुर्था", "Kurtha", "Cotton", "M", "Maroon", 2450, 1500, 3, None],
    ["A-12", "Cotton kurtha", "सुती कुर्था", "Kurtha", "Cotton", "L", "Maroon", 2450, 1500, 2, None],
]

HOW_TO_FILL = [
    "One row per size and colour. Rows with the same design code are one product.",
    "Required: Design code, Name and Price. Size or Colour stay empty if there is only one.",
    "Name, Nepali name, Category and Fabric: on a design's first row; later rows may be empty.",
    "Price and Cost in whole rupees. Stock is the number in the shop today (empty means 0).",
    "Barcode: only for tags already printed. Digits only. Empty: Hisabsar makes one.",
    "Only the first sheet is imported. For example:",
]


def template(kind: Literal["xlsx", "csv"]) -> bytes:
    """The file to fill in: the header only, so no example can be imported by mistake. In Excel, a
    second sheet says how to fill it, with examples."""
    header: list[Cell] = list(TEMPLATE_HEADERS.values())
    if kind == "csv":
        out = io.StringIO()
        csv.writer(out).writerow(header)
        return ("\ufeff" + out.getvalue()).encode()  # the BOM makes Excel read it as UTF-8
    book = Workbook()
    sheet = book.worksheets[0]
    sheet.title = "Products"
    sheet.append(header)
    sheet.freeze_panes = "A2"
    help_sheet = book.create_sheet("How to fill")
    for line in HOW_TO_FILL:
        help_sheet.append([line])
    help_sheet.append([])
    help_sheet.append(header)
    for example in EXAMPLES:
        help_sheet.append(example)
    out_bytes = io.BytesIO()
    book.save(out_bytes)
    return out_bytes.getvalue()
