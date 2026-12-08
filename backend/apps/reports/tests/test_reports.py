"""Reports (2E): sales summary and payment methods, on screen and in Excel. The figures agree with
Home, and a day never changes once it is over (Q14)."""

from datetime import date, timedelta
from io import BytesIO
from typing import Any
from uuid import uuid4

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from openpyxl import load_workbook

from apps.accounts.models import Membership, Role, User
from apps.core.testing import Browser
from apps.parties.tests.test_customers_api import customer, on_credit, receive
from apps.reports.excel import Column, Sheet, xlsx
from apps.reports.selectors.tables import Span, spans
from apps.sales.tests.test_push import owner, push, variants
from apps.tenancy.context import tenant_context

from .test_dashboard import dashboard, qr, sold, today

pytestmark = pytest.mark.django_db


def report(browser: Browser, name: str, first: date, last: date | None = None, **query: str) -> Any:
    params = "&".join(f"{k}={v}" for k, v in query.items())
    url = f"/reports/{name}?firstDay={first}&lastDay={last or first}&{params}"
    response = browser.get(url)
    assert response.status_code == 200, response.json()
    return response.json()


def take_back(browser: Browser, sale_id: str, method: str = "CASH") -> None:
    line = browser.get(f"/sales/{sale_id}").json()["lines"][0]["id"]
    body = {
        "clientUuid": str(uuid4()),
        "lines": [{"saleLineId": line, "qty": 1, "damaged": False}],
        "refundMethod": method,
    }
    response = browser.post(f"/sales/{sale_id}/returns", body)
    assert response.status_code == 200, response.json()


def test_days_and_months_follow_the_calendar_and_are_cut_to_the_period() -> None:
    # 2026-11-10 is 2083 Kartik 24; Mangsir 1 is 2026-11-17; Poush 1 is 2026-12-16.
    bs = spans(date(2026, 11, 10), date(2026, 12, 20), "month", "bs")
    assert bs == [
        Span(date(2026, 11, 10), date(2026, 11, 16)),
        Span(date(2026, 11, 17), date(2026, 12, 15)),
        Span(date(2026, 12, 16), date(2026, 12, 20)),
    ]
    ad = spans(date(2026, 11, 10), date(2026, 12, 20), "month", "ad")
    assert ad == [
        Span(date(2026, 11, 10), date(2026, 11, 30)),
        Span(date(2026, 12, 1), date(2026, 12, 20)),
    ]
    assert len(spans(date(2026, 12, 1), date(2026, 12, 7), "day", "bs")) == 7


def test_sales_summary_agrees_with_home_and_a_past_day_never_changes(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    [old] = push(browser, femina, sold(ids["M"], 1, days_ago=2))
    push(browser, femina, sold(ids["L"], 2, days_ago=2, **_l_bill(ids["L"])))
    first, last = today() - timedelta(days=2), today()
    before = report(browser, "sales-summary", first, last)["rows"][0]

    # Today: a new bill, and the piece from two days ago comes back.
    push(browser, femina, sold(ids["M"], 3))
    take_back(browser, old["saleId"])

    summary = report(browser, "sales-summary", first, last)
    assert [r["firstDay"] for r in summary["rows"]] == [str(first + timedelta(n)) for n in range(3)]
    assert summary["rows"][0] == before  # two days ago is as it was
    assert summary["rows"][0] | {"firstDay": "", "lastDay": ""} == {
        "firstDay": "",
        "lastDay": "",
        "bills": 2,
        "salesNpr": 3450,
        "discountNpr": 0,
        "givenBackNpr": 0,
        "netSalesNpr": 3450,
        "vatNpr": 0,
        "averageBillNpr": 1725,
    }
    assert summary["rows"][2] | {"firstDay": "", "lastDay": ""} == {
        "firstDay": "",
        "lastDay": "",
        "bills": 1,
        "salesNpr": 2450,
        "discountNpr": 0,
        "givenBackNpr": 2450,
        "netSalesNpr": 0,
        "vatNpr": 0,
        "averageBillNpr": 2450,
    }
    total = summary["total"]
    assert (total["firstDay"], total["lastDay"]) == (str(first), str(last))
    assert (total["bills"], total["netSalesNpr"], total["averageBillNpr"]) == (3, 3450, 1967)
    home = dashboard(browser, first, last)["totals"]
    assert (home["salesNpr"], home["bills"], home["averageBillNpr"]) == (3450, 3, 1967)


def test_a_cancel_lowers_its_own_day_and_vat_leaves_with_what_comes_back(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    # 2 L at 1,000 with 13 % VAT on top: 130 each, 2,260 in all.
    with_vat = {
        "vatMode": "added",
        "lines": [{"variantId": ids["L"], "qty": 2, "unitPriceNpr": 1000, "discount": None}],
        "payments": [{"method": "CASH", "amountNpr": 2260, "tenderedNpr": 2260}],
        "totals": {"subtotalNpr": 2000, "discountNpr": 0, "vatNpr": 260, "totalNpr": 2260},
    }
    [returned, cancelled] = push(
        browser,
        femina,
        sold(ids["L"], 1, days_ago=1, **with_vat),
        sold(ids["L"], 2, days_ago=1, **with_vat),
    )
    take_back(browser, returned["saleId"])  # one piece back today: 1,130, of it 130 VAT
    cancel = browser.post(f"/sales/{cancelled['saleId']}/cancel", {"reason": "Wrong design"})
    assert cancel.status_code == 200, cancel.json()  # the whole bill, today

    yesterday, today_ = report(browser, "sales-summary", today() - timedelta(days=1), today())[
        "rows"
    ]
    # Yesterday keeps its money; only its count of bills loses the cancelled one (as on Home).
    assert (yesterday["salesNpr"], yesterday["vatNpr"], yesterday["bills"]) == (4520, 520, 1)
    assert (today_["givenBackNpr"], today_["netSalesNpr"], today_["vatNpr"]) == (3390, -3390, -390)


def test_months_add_up_their_days(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    push(browser, femina, *(sold(ids["M"], n, days_ago=n * 9) for n in range(1, 5)))
    first, last = today() - timedelta(days=40), today()
    days = report(browser, "sales-summary", first, last)
    months = report(browser, "sales-summary", first, last, by="month")
    assert 2 <= len(months["rows"]) <= 3
    assert sum(r["netSalesNpr"] for r in months["rows"]) == days["total"]["netSalesNpr"] == 4 * 2450
    assert months["total"] == days["total"]
    assert months["rows"][0]["firstDay"] == str(first)
    assert months["rows"][-1]["lastDay"] == str(last)


def test_payment_methods_and_money_in(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    sita = customer(browser)
    [cash_bill, _, _] = push(
        browser,
        femina,
        sold(ids["M"], 1),  # cash 2,450
        sold(ids["L"], 2, **_l_bill(ids["L"], payments=qr(1000))),  # QR 1,000
        sold(ids["M"], 3, customerId=sita["id"], payments=on_credit("", "", cash=450)["payments"]),
    )
    take_back(browser, cash_bill["saleId"], "QR_STATIC")  # 2,450 back by QR
    assert receive(browser, femina, sita["id"], 500).status_code == 200
    assert receive(browser, femina, sita["id"], 300, "BANK").status_code == 200

    [day] = report(browser, "payments", today())["rows"]
    assert day | {"firstDay": "", "lastDay": ""} == {
        "firstDay": "",
        "lastDay": "",
        "cashNpr": 2450 + 450,
        "qrNpr": 1000,
        "creditNpr": 2000,
        "givenBackCashNpr": 0,
        "givenBackQrNpr": 2450,
        "receivedCashNpr": 500,
        "receivedQrNpr": 0,
        "receivedBankNpr": 300,
        "moneyInNpr": 2900 + 1000 - 2450 + 800,
    }
    # Money in is net sales, less what went on credit, plus credit paid back.
    net = report(browser, "sales-summary", today())["total"]["netSalesNpr"]
    assert day["moneyInNpr"] == net - day["creditNpr"] + 800


def test_items_sold_by_design_size_colour_and_category_add_up_to_net_sales(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)  # A-12: M NPR 2,450 (cost 1,500), L NPR 1,000 (cost 600), Maroon
    [old, _, cancelled, _] = push(
        browser,
        femina,
        sold(ids["M"], 1, days_ago=3),
        sold(ids["M"], 2),
        sold(ids["L"], 3, **_l_bill(ids["L"])),
        sold(ids["L"], 4, **_l_bill(ids["L"])),
    )
    take_back(browser, old["saleId"])  # from a bill before the period: comes off this period
    assert browser.post(f"/sales/{cancelled['saleId']}/cancel", {"reason": "x"}).status_code == 200

    found = report(browser, "items", today(), group="product")
    [design] = found["rows"]
    assert (design["code"], design["soldQty"], design["backQty"], design["qty"]) == (
        "A-12",
        3,
        2,
        1,
    )
    assert (design["salesNpr"], design["sharePercent"]) == (2450 + 1000 - 2450 - 1000 + 1000, 100)
    assert [(p["size"], p["qty"], p["salesNpr"]) for p in design["parts"]] == [
        ("L", 1, 1000),
        ("M", 0, 0),
    ]
    # Profit: an L kept (1,000 - 600); the M sold today and the M back cancel out.
    assert (design["profitNpr"], found["total"]["profitNpr"]) == (400, 400)
    net = report(browser, "sales-summary", today())["total"]["netSalesNpr"]
    assert found["total"]["salesNpr"] == net == 1000

    sizes = report(browser, "items", today(), group="size")["rows"]
    assert [(r["name"], r["qty"], r["salesNpr"], r["sharePercent"]) for r in sizes] == [
        ("L", 1, 1000, 100),
        ("M", 0, 0, 0),
    ]
    [colour] = report(browser, "items", today(), group="colour")["rows"]
    assert (colour["name"], colour["qty"]) == ("Maroon", 1)
    [category] = report(browser, "items", today(), group="category")["rows"]
    assert (category["name"], category["salesNpr"]) == ("", 1000)  # no category


def test_items_profit_only_for_those_who_may_see_costs(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    push(browser, femina, sold(variants(browser)["M"], 1))
    with tenant_context(femina):
        role = Role.objects.create(tenant=femina, name="Clerk", permissions=["reports.view"])
        user = User.objects.create_user("c@femina.test", "a-long-password", full_name="C")
        Membership.objects.create(tenant=femina, user=user, role=role)
    clerk = Browser()
    assert clerk.log_in(email="c@femina.test", password="a-long-password").status_code == 200
    seen = report(clerk, "items", today())
    assert (seen["rows"][0]["profitNpr"], seen["total"]["profitNpr"]) == (None, None)
    period = f"firstDay={today()}&lastDay={today()}"
    sheet = load_workbook(BytesIO(clerk.get(f"/reports/items:export?{period}").content)).active
    assert sheet is not None
    headings = [c.value for c in next(r for r in sheet.iter_rows() if r[0].value == "Design")]
    assert headings == [
        "Design",
        "Code",
        "Category",
        "Pieces sold",
        "Pieces back",
        "Net pieces",
        "Net sales",
        "Share of sales",
        "Sizes and colours",
    ]
    owners = load_workbook(BytesIO(browser.get(f"/reports/items:export?{period}").content)).active
    assert owners is not None
    values = [[c.value for c in r] for r in owners.iter_rows()]
    heading = next(i for i, r in enumerate(values) if r[0] == "Design")
    assert values[heading][8:10] == ["Profit", "Pieces with no cost"]
    assert values[heading + 1][:3] == ["Cotton Kurta Set", "A-12", None]
    assert values[heading + 1][10] == "M Maroon 1"


def test_the_excel_file_has_the_same_rows_headings_in_nepali_and_sums(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    push(browser, femina, sold(ids["M"], 1, days_ago=1), sold(ids["M"], 2))
    first = today() - timedelta(days=1)
    url = f"/reports/sales-summary:export?firstDay={first}&lastDay={today()}&language=ne"
    response = browser.get(url)
    assert response.status_code == 200
    assert response["Content-Type"].startswith("application/vnd.openxmlformats")
    assert response["Content-Disposition"].startswith('attachment; filename="femina-sales-summary-')

    sheet = load_workbook(BytesIO(response.content)).active
    assert sheet is not None
    values: list[list[Any]] = [[c.value for c in row] for row in sheet.iter_rows()]
    assert values[0][0] == "Femina · बिक्री सारांश"
    heading = next(i for i, row in enumerate(values) if row[0] == "दिन")
    assert values[heading][:4] == ["दिन", "मिति (AD)", "बिल", "बिक्री"]
    rows = values[heading + 1 : heading + 3]
    assert [r[3] for r in rows] == [2450, 2450]
    assert rows[0][1].date() == first
    totals = values[heading + 3]
    assert totals[0] == "जम्मा"
    assert totals[3] == f"=SUM(D{heading + 2}:D{heading + 3})"
    assert sheet.cell(row=heading + 2, column=4).number_format.startswith("[>=10000000]")


def test_text_that_looks_like_a_formula_stays_text() -> None:
    content = xlsx(
        Sheet(
            name="Items",
            title="Femina · Items",
            lines=[],
            columns=[Column("Design", "text")],
            rows=[["=HYPERLINK(1)"]],
        )
    )
    sheet = load_workbook(BytesIO(content)).active
    assert sheet is not None
    cell = sheet.cell(row=4, column=1)
    assert (cell.value, cell.data_type) == ("=HYPERLINK(1)", "s")


@pytest.mark.parametrize("name", ["sales-summary", "payments", "items"])
@pytest.mark.parametrize(
    "query",
    ["firstDay=2026-12-08&lastDay=2026-12-07", "firstDay=2025-12-01&lastDay=2026-12-08", "by=week"],
)
def test_the_query_is_checked(shops: Any, name: str, query: str) -> None:
    if query == "by=week":  # rows by week, or items by week: neither exists
        query = f"firstDay={today()}&lastDay={today()}&{'group' if name == 'items' else 'by'}=week"
    assert owner().get(f"/reports/{name}?{query}").status_code == 400
    assert owner().get(f"/reports/{name}:export?{query}").status_code == 400


@pytest.mark.parametrize("name", ["sales-summary", "payments", "items"])
def test_each_shop_sees_its_own_and_staff_need_reports_view(shops: Any, name: str) -> None:
    femina, _ = shops
    browser = owner()
    push(browser, femina, sold(variants(browser)["M"], 1))
    other = report(owner("other", "x@other.test"), name, today())
    assert other["rows"] == [] or name != "items"
    assert all(
        v in (0, "", []) for k, v in other["total"].items() if k not in ("firstDay", "lastDay")
    )

    with tenant_context(femina):
        role = Role.objects.create(tenant=femina, name="Seller", permissions=["sales.create"])
        user = User.objects.create_user("s@femina.test", "a-long-password", full_name="S")
        Membership.objects.create(tenant=femina, user=user, role=role)
    seller = Browser()
    assert seller.log_in(email="s@femina.test", password="a-long-password").status_code == 200
    period = f"firstDay={today()}&lastDay={today()}"
    assert seller.get(f"/reports/{name}?{period}").status_code == 403
    assert seller.get(f"/reports/{name}:export?{period}").status_code == 403


@pytest.mark.parametrize("name", ["sales-summary", "payments", "items"])
def test_queries_do_not_grow_with_bills_or_days(shops: Any, name: str) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    push(browser, femina, sold(ids["M"], 1))
    with CaptureQueriesContext(connection) as few:
        report(browser, name, today())
    push(browser, femina, *(sold(ids["L"], n, days_ago=n % 20) for n in range(2, 14)))
    with CaptureQueriesContext(connection) as many:
        report(browser, name, today() - timedelta(days=90), today(), by="month")
    assert len(many) == len(few), "N+1: queries grow with bills or days"


def _l_bill(variant_id: str, **overrides: Any) -> dict[str, Any]:
    """The fields that make `sold` one L kurtha at NPR 1,000, paid in cash."""
    return {
        "lines": [{"variantId": variant_id, "qty": 1, "unitPriceNpr": 1000, "discount": None}],
        "payments": [{"method": "CASH", "amountNpr": 1000, "tenderedNpr": 1000}],
        "totals": {"subtotalNpr": 1000, "discountNpr": 0, "vatNpr": 0, "totalNpr": 1000},
        **overrides,
    }
