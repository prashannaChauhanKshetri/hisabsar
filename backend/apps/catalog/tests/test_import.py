"""Importing products from a file (1G): the preview says it all, the import saves all or nothing."""

import csv
import io
import time
import zipfile
from typing import Any
from uuid import uuid4

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test.utils import CaptureQueriesContext
from openpyxl import Workbook, load_workbook

from apps.accounts.models import Membership, Role, User
from apps.audit.models import AuditLog
from apps.catalog.models import ImportBatch, OptionValue, Variant
from apps.core.testing import Browser
from apps.inventory.models import StockLevel, StockMovement
from apps.sales.tests.test_push import owner
from apps.tenancy.context import tenant_context

pytestmark = pytest.mark.django_db

HEADER = ["Design code", "Name", "Category", "Size", "Colour", "Price", "Cost", "Stock", "Barcode"]


def as_csv(*rows: list[Any], header: list[str] = HEADER, delimiter: str = ",") -> bytes:
    out = io.StringIO()
    writer = csv.writer(out, delimiter=delimiter)
    writer.writerow(header)
    writer.writerows(rows)
    return ("﻿" + out.getvalue()).encode()


def as_xlsx(*rows: list[Any], header: list[str] = HEADER) -> bytes:
    book = Workbook()
    sheet = book.worksheets[0]
    sheet.append(header)
    for row in rows:
        sheet.append(row)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


KURTHA = [
    ["A-12", "Cotton kurtha", "Kurtha", "38", "Rust", "2,450", 1500, 3, ""],
    ["A-12", "", "", "40", "Rust", "NPR 2,450", 1500, 2, ""],
    ["B-7", "Pathani kurtha", "pathani kurtha", "", "", 8000, "", "", "8901234567890"],  # shop's
]


def file(content: bytes, name: str = "products.csv") -> SimpleUploadedFile:
    return SimpleUploadedFile(name, content)


def preview(browser: Browser, content: bytes, name: str = "products.csv") -> dict[str, Any]:
    response = browser.upload("/products/import/preview", {"file": file(content, name)})
    return {"http": response.status_code, **response.json()}


def imported(browser: Browser, content: bytes, key: str | None = None, **extra: Any) -> Any:
    body = {
        "file": file(content, extra.pop("name", "products.csv")),
        "clientUuid": key or str(uuid4()),
    }
    return browser.upload("/products/import", body)


def problems(result: dict[str, Any]) -> list[tuple[int, str, str]]:
    return [(p["row"], p["column"], p["code"]) for p in result["problems"]]


@pytest.mark.parametrize("make", [as_csv, as_xlsx])
def test_the_preview_shows_what_will_be_added_and_saves_nothing(shops: Any, make: Any) -> None:
    femina, _ = shops
    browser = owner()
    name = "products.csv" if make is as_csv else "products.xlsx"
    result = preview(browser, make(*KURTHA), name)
    assert result["http"] == 200, result
    assert (result["rows"], result["problemCount"]) == (3, 0)
    assert (result["newProducts"], result["newVariants"], result["stockUnits"]) == (2, 3, 5)
    assert result["newCategories"] == ["Kurtha"]
    assert (result["newSizes"], result["newColours"]) == (["38", "40"], ["Rust"])
    assert [(r["code"], r["size"], r["priceNpr"]) for r in result["lines"]] == [
        ("A-12", "38", 2450),
        ("A-12", "40", 2450),
        ("B-7", "", 8000),
    ]
    with tenant_context(femina):
        assert not Variant.objects.for_tenant(femina).exists()


def test_importing_saves_products_barcodes_stock_and_a_record(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    response = imported(browser, as_csv(*KURTHA))
    assert response.status_code == 201, response.json()
    assert {k: response.json()[k] for k in ("products", "variants", "stockUnits")} == {
        "products": 2,
        "variants": 3,
        "stockUnits": 5,
    }
    with tenant_context(femina):
        variants = {
            (v.product.code, v.size): v
            for v in Variant.objects.for_tenant(femina).select_related("product")
        }
        assert variants[("B-7", "")].barcode == "8901234567890"  # the printed tag is kept (I3)
        assert variants[("A-12", "38")].barcode.startswith("2")  # made by Hisabsar
        assert variants[("A-12", "38")].cost_npr == 1500
        level = StockLevel.objects.for_tenant(femina).get(variant=variants[("A-12", "38")])
        assert level.on_hand == 3
        opening = StockMovement.objects.for_tenant(femina).get(variant=variants[("A-12", "40")])
        batch = ImportBatch.objects.for_tenant(femina).get()
        assert (opening.kind, opening.source_type, opening.source_id) == (
            "OPENING",
            "ImportBatch",
            str(batch.pk),
        )
        assert (
            AuditLog.objects.for_tenant(femina).get(action="products.imported").data["variants"]
            == 3
        )
        assert variants[("A-12", "38")].product.category.name == "Kurtha"
        assert variants[("B-7", "")].product.category.name == "Pathani Kurtha"
        sizes = OptionValue.objects.for_tenant(femina).filter(kind="size").order_by("sort_order")
        assert list(sizes.values_list("value", flat=True))[-3:] == ["Free size", "38", "40"]


def test_sending_the_import_again_saves_it_once(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    key = str(uuid4())
    first = imported(browser, as_csv(*KURTHA), key)
    again = imported(browser, as_csv(*KURTHA), key)
    assert (again.status_code, again.json()) == (201, first.json())
    with tenant_context(femina):
        assert Variant.objects.for_tenant(femina).count() == 3


def test_a_design_that_exists_gets_only_its_new_sizes_and_colours(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    imported(browser, as_csv(*KURTHA))
    more = as_csv(
        ["a-12", "Cotton kurtha", "", "38", "rust", 9999, "", 50, ""],  # there: left as it is
        ["A-12", "", "", "XL", "Rust", 2600, "", 1, ""],  # new size of an existing design
    )
    result = preview(browser, more)
    assert (result["newProducts"], result["existingProducts"]) == (0, 1)
    assert (result["newVariants"], result["existingVariants"]) == (1, 1)
    assert result["newSizes"] == [] and result["newColours"] == []  # XL is one of the shop's
    assert [line["exists"] for line in result["lines"]] == [True, False]
    assert imported(browser, more).status_code == 201
    with tenant_context(femina):
        m = Variant.objects.for_tenant(femina).get(product__code="A-12", size="38")
        assert m.price_npr == 2450
        assert StockLevel.objects.for_tenant(femina).get(variant=m).on_hand == 3
        assert Variant.objects.for_tenant(femina).get(size="XL").colour == "Rust"


def test_every_problem_is_shown_with_its_row_and_column(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    imported(browser, as_csv(["C-1", "Old", "", "", "", 100, "", "", "8901234567890"]))
    bad = as_csv(
        ["A-12", "Cotton kurtha", "Kurtha", "M", "Maroon", "2450.50", "", "", ""],  # row 2
        ["A-12", "Silk kurtha", "", "M", "Maroon", 2450, "-5", "two", ""],  # row 3
        ["", "No code", "", "", "", "", "", "", ""],  # row 4
        ["B-7", "", "", "", "", 100, "", "", "12AB"],  # row 5
        ["B-8", "Saree", "", "", "", 100, "", "", "8901234567890"],  # row 6
        ["B-9", "Saree", "", "", "", 100, "", "", "555"],  # row 7
        ["B-10", "Saree", "", "", "", 100, "", "", "555"],  # row 8
        ["B-11", "x" * 121, "", "", "", 100_000_000, "", "", ""],  # row 9
    )
    result = preview(browser, bad)
    assert problems(result) == [
        (2, "price", "not_whole_number"),
        (3, "cost", "negative"),
        (3, "stock", "not_whole_number"),
        (3, "name", "not_same_as_row"),
        (3, "size", "listed_twice"),
        (4, "code", "required"),
        (4, "price", "required"),
        (5, "name", "required"),
        (5, "barcode", "barcode_not_digits"),
        (6, "barcode", "barcode_taken"),
        (8, "barcode", "barcode_listed_twice"),
        (9, "name", "too_long"),
        (9, "price", "too_large"),
    ]
    assert result["problems"][3]["otherRow"] == 2
    refused = imported(browser, bad)
    assert (refused.status_code, refused.json()["code"]) == (400, "import_has_problems")
    with tenant_context(femina):
        assert Variant.objects.for_tenant(femina).count() == 1  # nothing from the bad file


def test_headers_in_any_order_in_nepali_with_semicolons_and_extra_columns(shops: Any) -> None:
    browser = owner()
    header = ["मूल्य", "नाम", "Notes", "डिजाइन कोड", "रङ"]
    content = as_csv(["१,२००", "कुर्था", "ignore me", "N-1", "Red"], header=header, delimiter=";")
    result = preview(browser, content)
    assert result["problemCount"] == 0, result["problems"]
    assert result["ignoredColumns"] == ["Notes"]
    assert [(r["code"], r["colour"], r["priceNpr"]) for r in result["lines"]] == [
        ("N-1", "Red", 1200)
    ]


def test_missing_required_columns_are_named(shops: Any) -> None:
    result = preview(owner(), as_csv(["A-1", "x"], header=["Design code", "Size"]))
    assert problems(result) == [(1, "name", "missing_column"), (1, "price", "missing_column")]


@pytest.mark.parametrize(
    ("content", "name", "status", "code"),
    [
        (b"\xff\xfe\x00bad", "products.csv", 400, "import_unreadable"),
        (b"not a zip", "products.xlsx", 400, "import_unreadable"),
        (b"Design code,Name,Price\n", "products.pdf", 400, "import_unreadable"),
        (b"", "products.csv", 400, None),
        (b"x" * (5 * 1024 * 1024 + 1), "products.csv", 413, "import_too_large"),
    ],
)
def test_files_that_cannot_be_read_say_why(
    shops: Any, content: bytes, name: str, status: int, code: str | None
) -> None:
    result = preview(owner(), content, name)
    assert result["http"] == status
    if code:
        assert result["code"] == code


def test_a_zip_bomb_is_refused_before_it_is_unpacked(shops: Any) -> None:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("xl/worksheets/sheet1.xml", b"0" * (61 * 1024 * 1024))
    result = preview(owner(), out.getvalue(), "bomb.xlsx")
    assert (result["http"], result["code"]) == (413, "import_too_large")


def test_more_than_10000_rows_is_refused(shops: Any) -> None:
    rows = [[f"A-{i}", "x", "", "", "", 1, "", "", ""] for i in range(10_001)]
    result = preview(owner(), as_csv(*rows))
    assert (result["http"], result["code"]) == (413, "import_too_large")


def test_8000_sizes_and_colours_import_quickly_and_queries_do_not_grow(shops: Any) -> None:
    browser = owner()

    def rows(n: int, prefix: str) -> bytes:
        return as_csv(
            *[
                [
                    f"{prefix}{i // 8}",
                    "Kurtha",
                    "Kurtha",
                    f"S{i % 4}",
                    f"C{i // 4 % 2}",
                    100,
                    50,
                    1,
                    "",
                ]
                for i in range(n)
            ]
        )

    imported(browser, rows(16, "W-"))  # creates the category, sizes and colours first
    with CaptureQueriesContext(connection) as few:
        assert imported(browser, rows(16, "F-")).status_code == 201
    started = time.monotonic()
    with CaptureQueriesContext(connection) as many:
        response = imported(browser, rows(8000, "M-"))
    assert response.status_code == 201
    assert time.monotonic() - started < 30
    assert len(many) == len(few)


def test_generated_barcodes_skip_numbers_kept_from_printed_tags(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    # A tag printed elsewhere happens to carry the number Hisabsar would make next.
    imported(browser, as_csv(["T-1", "Tagged", "", "", "", 100, "", "", "20000001"]))
    response = imported(browser, as_csv(["T-2", "New", "", "", "", 100, "", "", ""]))
    assert response.status_code == 201
    with tenant_context(femina):
        assert Variant.objects.for_tenant(femina).get(product__code="T-2").barcode == "20000002"


def test_the_template_has_the_headers_and_imports_as_it_is(shops: Any) -> None:
    browser = owner()
    xlsx = browser.get("/products/import/template?kind=xlsx")
    assert xlsx.status_code == 200
    book = load_workbook(io.BytesIO(xlsx.content))
    assert [c.value for c in book.worksheets[0][1]][:3] == ["Design code", "Name", "Nepali name"]
    assert book.worksheets[0].max_row == 1  # no example rows to import by mistake
    csv_file = browser.get("/products/import/template?kind=csv")
    assert csv_file.content.decode("utf-8-sig").startswith("Design code,Name,")
    assert preview(browser, xlsx.content, "t.xlsx")["rows"] == 0


def test_another_shop_and_people_who_may_not_edit_the_catalog(shops: Any) -> None:
    femina, _ = shops
    owner_browser = owner()
    imported(owner_browser, as_csv(*KURTHA))
    # The other shop sees nothing of Femina's: the same codes are new there.
    stranger = owner("other", "x@other.test")
    assert preview(stranger, as_csv(*KURTHA))["newProducts"] == 2
    with tenant_context(femina):
        role = Role.objects.create(tenant=femina, name="Cashier", permissions=["sales.create"])
        user = User.objects.create_user("c@femina.test", "a-long-password", full_name="C")
        Membership.objects.create(tenant=femina, user=user, role=role)
    cashier = Browser()
    assert cashier.log_in(email="c@femina.test", password="a-long-password").status_code == 200
    assert preview(cashier, as_csv(*KURTHA))["http"] == 403
    assert imported(cashier, as_csv(*KURTHA)).status_code == 403
    assert cashier.get("/products/import/template?kind=csv").status_code == 403
