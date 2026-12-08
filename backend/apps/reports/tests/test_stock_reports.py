"""Reports on today's stock (2E): slow movers (R4) and stock value (R5). Both count the stock as
Home does, so their totals agree with Home's."""

from datetime import timedelta
from io import BytesIO
from typing import Any

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from openpyxl import load_workbook

from apps.accounts.models import Membership, Role, User
from apps.catalog.models import Product
from apps.core.testing import Browser
from apps.sales.tests.test_push import GRID, owner, push, variants
from apps.tenancy.context import tenant_context

from .test_dashboard import dashboard, sold, today

pytestmark = pytest.mark.django_db

RAYON = {
    "code": "B-7",
    "name": "Rayon Kurtha",
    "variants": [
        {"size": "S", "colour": "Navy", "priceNpr": 1800, "costNpr": 1100, "openingQty": 2},
        {"size": "M", "colour": "Navy", "priceNpr": 1800, "costNpr": None, "openingQty": 1},
    ],
}


def get(browser: Browser, url: str) -> Any:
    response = browser.get(url)
    assert response.status_code == 200, response.json()
    return response.json()


def two_designs(shop: Any, browser: Browser) -> dict[str, str]:
    """A-12 (M x3 at cost 1,500, L x1 at cost 600) and B-7 (S x2 at cost 1,100, M x1 with no
    cost), both added 100 days ago."""
    ids = variants(browser)
    rayon = browser.post("/products", RAYON).json()
    ids |= {f"B-{v['size']}": v["id"] for v in rayon["variants"]}
    with tenant_context(shop):
        Product.objects.for_tenant(shop).update(created_at=timezone.now() - timedelta(days=100))
    return ids


def l_bill(variant_id: str, seq: int, days_ago: int) -> dict[str, Any]:
    return sold(
        variant_id,
        seq,
        days_ago=days_ago,
        lines=[{"variantId": variant_id, "qty": 1, "unitPriceNpr": 1000, "discount": None}],
        payments=[{"method": "CASH", "amountNpr": 1000, "tenderedNpr": 1000}],
        totals={"subtotalNpr": 1000, "discountNpr": 0, "vatNpr": 0, "totalNpr": 1000},
    )


def test_slow_movers_longest_unsold_first_and_a_cancelled_bill_sold_nothing(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = two_designs(femina, browser)
    push(browser, femina, l_bill(ids["L"], 1, days_ago=45))
    [rayon] = push(browser, femina, sold(ids["B-S"], 2))
    cancel = browser.post(f"/sales/{rayon['saleId']}/cancel", {"reason": "Wrong design"})
    assert cancel.status_code == 200

    slow = get(browser, "/reports/slow-movers?days=30")
    assert [(r["code"], r["onHand"], r["days"]) for r in slow["rows"]] == [
        ("B-7", 3, 100),  # never sold (its one bill was cancelled): counted from when it came
        ("A-12", 3, 45),
    ]
    b7, a12 = slow["rows"]
    assert (b7["lastSold"], b7["added"]) == (None, str(today() - timedelta(days=100)))
    assert a12["lastSold"] == str(today() - timedelta(days=45))
    assert [(p["size"], p["colour"], p["onHand"]) for p in b7["parts"]] == [
        ("S", "Navy", 2),
        ("M", "Navy", 1),
    ]
    assert (b7["valueNpr"], b7["noCostQty"]) == (2200, 1)
    assert (a12["valueNpr"], a12["noCostQty"]) == (4500, 0)  # M x3 at 1,500; L sold
    total = slow["total"]
    assert (total["onHand"], total["valueNpr"], total["noCostQty"]) == (6, 6700, 1)
    assert dashboard(browser)["slowMoverCount"] == 2  # Home's 30 days, the same designs

    # Sold 45 days ago: not slow over 60 days.
    assert [r["code"] for r in get(browser, "/reports/slow-movers?days=60")["rows"]] == ["B-7"]


def test_stock_value_by_design_size_colour_and_category_agrees_with_home(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    two_designs(femina, browser)

    by_design = get(browser, "/reports/stock-value")
    assert [(r["code"], r["onHand"], r["costNpr"], r["priceNpr"]) for r in by_design["rows"]] == [
        ("A-12", 4, 5100, 8350),
        ("B-7", 3, 2200, 5400),
    ]
    assert [r["sharePercent"] for r in by_design["rows"]] == [70, 30]
    total = by_design["total"]
    assert (total["onHand"], total["costNpr"], total["priceNpr"], total["noCostQty"]) == (
        7,
        7300,
        13750,
        1,
    )
    assert dashboard(browser)["stock"] == {"units": 7, "valueNpr": 7300}

    sizes = get(browser, "/reports/stock-value?group=size")["rows"]
    assert [(r["name"], r["onHand"]) for r in sizes] == [("M", 4), ("S", 2), ("L", 1)]
    colours = get(browser, "/reports/stock-value?group=colour")["rows"]
    assert [(r["name"], r["costNpr"]) for r in colours] == [("Maroon", 5100), ("Navy", 2200)]
    [none] = get(browser, "/reports/stock-value?group=category")["rows"]
    assert (none["name"], none["onHand"]) == ("", 7)
    for group in ("size", "colour", "category"):
        assert get(browser, f"/reports/stock-value?group={group}")["total"] == total


def test_the_excel_files_name_today_and_hold_the_rows(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    two_designs(femina, browser)

    response = browser.get("/reports/slow-movers:export?days=30&language=ne")
    assert response.status_code == 200
    disposition = response["Content-Disposition"]
    assert disposition.startswith('attachment; filename="femina-slow-movers-20')
    assert "_" not in disposition.split("slow-movers-")[1]  # one day: today
    sheet = load_workbook(BytesIO(response.content)).active
    assert sheet is not None
    values: list[list[Any]] = [[c.value for c in r] for r in sheet.iter_rows()]
    assert values[1][0].startswith("पछिल्ला 30 दिनमा नबिकेका")
    heading = next(i for i, r in enumerate(values) if r[0] == "डिजाइन")
    assert values[heading + 1][:5] == ["Cotton Kurta Set", "A-12", "छैन", 4, "कहिल्यै बिकेन"]

    response = browser.get("/reports/stock-value:export?group=size")
    sheet = load_workbook(BytesIO(response.content)).active
    assert sheet is not None
    values = [[c.value for c in r] for r in sheet.iter_rows()]
    assert values[1][0].startswith("As on ")
    heading = next(i for i, r in enumerate(values) if r[0] == "Size")
    assert values[heading][:4] == [
        "Size",
        "Pieces in stock",
        "Value at cost",
        "Value at selling price",
    ]
    assert [r[0] for r in values[heading + 1 : heading + 4]] == ["M", "S", "L"]
    assert values[heading + 4][0] == "Total"


def _clerk(shop: Any, permissions: list[str]) -> Browser:
    with tenant_context(shop):
        role = Role.objects.create(tenant=shop, name="Clerk", permissions=permissions)
        user = User.objects.create_user("c@femina.test", "a-long-password", full_name="C")
        Membership.objects.create(tenant=shop, user=user, role=role)
    clerk = Browser()
    assert clerk.log_in(email="c@femina.test", password="a-long-password").status_code == 200
    return clerk


def test_costs_only_for_those_who_may_see_them(shops: Any) -> None:
    femina, _ = shops
    two_designs(femina, owner())
    clerk = _clerk(femina, ["reports.view"])
    slow = get(clerk, "/reports/slow-movers")
    assert slow["total"]["valueNpr"] is None
    assert all(r["valueNpr"] is None for r in slow["rows"])
    assert clerk.get("/reports/stock-value").status_code == 403
    assert clerk.get("/reports/stock-value:export").status_code == 403
    sheet = load_workbook(BytesIO(clerk.get("/reports/slow-movers:export").content)).active
    assert sheet is not None
    headings = next(r for r in sheet.iter_rows(values_only=True) if r[0] == "Design")
    assert "Value at cost" not in headings


@pytest.mark.parametrize("name", ["slow-movers", "stock-value"])
def test_the_query_is_checked(shops: Any, name: str) -> None:
    query = "days=45" if name == "slow-movers" else "group=week"
    assert owner().get(f"/reports/{name}?{query}").status_code == 400
    assert owner().get(f"/reports/{name}:export?{query}").status_code == 400


@pytest.mark.parametrize("name", ["slow-movers", "stock-value"])
def test_each_shop_sees_its_own_and_staff_need_reports_view(shops: Any, name: str) -> None:
    femina, _ = shops
    two_designs(femina, owner())
    other = get(owner("other", "x@other.test"), f"/reports/{name}")
    assert other["rows"] == []
    assert other["total"]["onHand"] == 0

    seller = _clerk(femina, ["sales.create", "cost_price.view"])
    assert seller.get(f"/reports/{name}").status_code == 403
    assert seller.get(f"/reports/{name}:export").status_code == 403


@pytest.mark.parametrize("name", ["slow-movers", "stock-value"])
def test_queries_do_not_grow_with_designs(shops: Any, name: str) -> None:
    femina, _ = shops
    browser = owner()
    two_designs(femina, browser)
    with CaptureQueriesContext(connection) as few:
        get(browser, f"/reports/{name}")
    for n in range(5):
        browser.post("/products", GRID | {"code": f"C-{n}", "name": f"Kurtha {n}"})
    with tenant_context(femina):
        Product.objects.for_tenant(femina).update(created_at=timezone.now() - timedelta(days=100))
    with CaptureQueriesContext(connection) as many:
        assert len(get(browser, f"/reports/{name}")["rows"]) == 7
    assert len(many) == len(few), "N+1: queries grow with designs"
