"""GET /reports/dashboard: the owner's Home (2A). Figures agree with the bills and the drawer."""

from datetime import date, timedelta
from typing import Any
from uuid import uuid4

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.accounts.models import Membership, Role, User
from apps.catalog.models import Product
from apps.core.bsdate import NEPAL, fiscal_year_of, nepal_date_of
from apps.core.testing import Browser
from apps.parties.models import CustomerLedgerEntry
from apps.parties.tests.test_customers_api import customer, on_credit, receive
from apps.sales.tests.test_push import bill, owner, push, variants
from apps.tenancy.context import tenant_context

pytestmark = pytest.mark.django_db


def today() -> date:
    return nepal_date_of(timezone.now())


def sold(variant_id: str, seq: int, days_ago: int = 0, **overrides: Any) -> dict[str, Any]:
    """A bill made `days_ago` days ago (at this time of day), numbered for its fiscal year."""
    at = timezone.now() - timedelta(days=days_ago, minutes=1)
    return bill(
        variant_id,
        seq,
        billNo=f"FEM-R1-{fiscal_year_of(at).code}-{seq:06d}",
        billedAt=at.isoformat(),
        **overrides,
    )


def dashboard(browser: Browser, first: date | None = None, last: date | None = None) -> Any:
    first = first or today()
    last = last or first
    response = browser.get(f"/reports/dashboard?firstDay={first}&lastDay={last}")
    assert response.status_code == 200, response.json()
    return response.json()


def qr(amount: int) -> list[dict[str, Any]]:
    return [{"method": "QR_STATIC", "amountNpr": amount}]


def test_sales_cash_qr_bills_and_the_average_bill(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)  # M NPR 2,450 (3 in stock), L NPR 1,000 (1 in stock)
    push(browser, femina, sold(ids["M"], 1))  # cash
    l_bill = sold(
        ids["L"],
        2,
        lines=[{"variantId": ids["L"], "qty": 1, "unitPriceNpr": 1000, "discount": None}],
        payments=qr(1000),
        totals={"subtotalNpr": 1000, "discountNpr": 0, "vatNpr": 0, "totalNpr": 1000},
    )
    push(browser, femina, l_bill)

    home = dashboard(browser)
    assert home["totals"] == {
        "salesNpr": 3450,
        "bills": 2,
        "averageBillNpr": 1725,
        "cashNpr": 2450,
        "qrNpr": 1000,
        "givenBackNpr": 0,
    }
    # One day alone says nothing: the trend shows the 7 days ending today.
    assert len(home["trend"]) == 7
    assert home["trend"][-1] == {"day": str(today()), "salesNpr": 3450, "bills": 2}
    assert {p["salesNpr"] for p in home["trend"][:-1]} == {0}
    assert [(s["size"], s["qty"], s["salesNpr"]) for s in home["bestSellers"]] == [
        ("M", 1, 2450),
        ("L", 1, 1000),
    ]
    # L has run out (no level set: only what has run out is low); M has 2 left.
    assert [(s["size"], s["onHand"]) for s in home["lowStock"]] == [("L", 0)]
    assert home["lowStockCount"] == 1
    assert [(b["billNo"][-6:], b["methods"]) for b in home["recentBills"]] == [
        ("000002", ["QR_STATIC"]),
        ("000001", ["CASH"]),
    ]


def test_cancelled_and_returned_items_are_taken_off(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    [first] = push(browser, femina, sold(ids["M"], 1))
    [second] = push(browser, femina, sold(ids["M"], 2, payments=qr(2450)))
    cancelled = browser.post(f"/sales/{first['saleId']}/cancel", {"reason": "Wrong size"})
    assert cancelled.status_code == 200, cancelled.json()
    line = browser.get(f"/sales/{second['saleId']}").json()["lines"][0]["id"]
    returned = browser.post(
        f"/sales/{second['saleId']}/returns",
        {
            "clientUuid": str(uuid4()),
            "lines": [{"saleLineId": line, "qty": 1, "damaged": False}],
            "refundMethod": "QR_STATIC",
        },
    )
    assert returned.status_code == 200, returned.json()

    home = dashboard(browser)
    assert home["totals"] == {
        "salesNpr": 0,
        "bills": 1,  # the returned bill still stands; the cancelled one does not
        "averageBillNpr": 2450,
        "cashNpr": 0,
        "qrNpr": 0,
        "givenBackNpr": 4900,
    }
    assert home["trend"][-1]["salesNpr"] == 0
    assert home["bestSellers"] == []
    assert [b["status"] for b in home["recentBills"]] == ["COMPLETED", "CANCELLED"]


def test_a_cancel_today_of_an_earlier_bill_lowers_today_like_the_drawer(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    [old] = push(browser, femina, sold(ids["M"], 1, days_ago=2))
    browser.post(f"/sales/{old['saleId']}/cancel", {"reason": "Faulty stitching"})

    home = dashboard(browser, today() - timedelta(days=2), today())
    assert home["totals"]["salesNpr"] == 0
    trend = [(p["salesNpr"], p["bills"]) for p in home["trend"]][-3:]
    assert trend == [(2450, 0), (0, 0), (-2450, 0)]


def test_the_period_before_is_the_same_number_of_days(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    push(browser, femina, sold(ids["M"], 1, days_ago=8), sold(ids["M"], 2, days_ago=3))

    week = dashboard(browser, today() - timedelta(days=6), today())
    assert (week["totals"]["salesNpr"], week["previous"]["salesNpr"]) == (2450, 2450)
    assert len(week["trend"]) == 7
    day = dashboard(browser)
    assert (day["totals"]["bills"], day["previous"]["bills"]) == (0, 0)


@pytest.mark.parametrize(
    ("first", "last"),
    [("2026-12-08", "2026-12-07"), ("2025-12-01", "2026-12-08"), ("2026-12-08", "")],
)
def test_the_period_is_checked(shops: Any, first: str, last: str) -> None:
    response = owner().get(f"/reports/dashboard?firstDay={first}&lastDay={last}")
    assert response.status_code == 400


def test_each_shop_sees_only_its_own_figures(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    push(browser, femina, sold(variants(browser)["M"], 1))
    other = owner("other", "x@other.test")
    home = dashboard(other)
    assert (home["totals"]["salesNpr"], home["bestSellers"], home["recentBills"]) == (0, [], [])
    assert home["lowStock"] == []
    # Femina's login does not open the other shop.
    assert (
        browser.get(f"/reports/dashboard?firstDay={today()}&lastDay={today()}").status_code == 200
    )
    assert Browser("other").get("/reports/dashboard").status_code in (401, 403)


def test_staff_without_reports_view_cannot_see_it(shops: Any) -> None:
    femina, _ = shops
    with tenant_context(femina):
        role = Role.objects.create(tenant=femina, name="Seller", permissions=["sales.create"])
        user = User.objects.create_user("s@femina.test", "a-long-password", full_name="S")
        Membership.objects.create(tenant=femina, user=user, role=role)
    browser = Browser()
    assert browser.log_in(email="s@femina.test", password="a-long-password").status_code == 200
    assert (
        browser.get(f"/reports/dashboard?firstDay={today()}&lastDay={today()}").status_code == 403
    )


def test_queries_do_not_grow_with_bills_or_days(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    push(browser, femina, sold(ids["M"], 1))
    with CaptureQueriesContext(connection) as few:
        dashboard(browser)
    push(
        browser,
        femina,
        *(sold(ids["M" if n % 2 else "L"], n, days_ago=n % 5) for n in range(2, 12)),
    )
    with CaptureQueriesContext(connection) as many:
        dashboard(browser, today() - timedelta(days=29), today())
    assert len(many) == len(few), "N+1: queries grow with bills or days"


def test_what_sells_by_category_size_colour_and_hour(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)  # A-12, no category: M and L, both Maroon
    push(browser, femina, sold(ids["M"], 1), sold(ids["M"], 2), sold(ids["L"], 3))

    home = dashboard(browser)
    assert [(g["name"], g["qty"]) for g in home["categories"]] == [("", 3)]
    assert [(g["name"], g["qty"]) for g in home["sizes"]] == [("M", 2), ("L", 1)]
    assert [(g["name"], g["qty"], g["salesNpr"]) for g in home["colours"]] == [
        ("Maroon", 3, 3 * 2450)
    ]
    hour = (timezone.now() - timedelta(minutes=1)).astimezone(NEPAL).hour
    assert home["hours"] == [{"hour": hour, "bills": 3, "salesNpr": 3 * 2450}]


def test_profit_and_stock_value_at_cost_for_those_who_may_see_costs(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)  # M costs 1,500 (3 in stock), L costs 600 (1 in stock)
    [kept] = push(browser, femina, sold(ids["M"], 1))
    push(browser, femina, sold(ids["M"], 2))
    line = browser.get(f"/sales/{kept['saleId']}").json()["lines"][0]["id"]
    browser.post(
        f"/sales/{kept['saleId']}/returns",
        {
            "clientUuid": str(uuid4()),
            "lines": [{"saleLineId": line, "qty": 1, "damaged": False}],
            "refundMethod": "CASH",
        },
    )

    home = dashboard(browser)
    # One M kept: 2,450 - 1,500. The returned one went back on the shelf.
    assert home["profit"] == {"profitNpr": 950, "marginPercent": 39, "unknownCostItems": 0}
    assert home["stock"] == {"units": 3, "valueNpr": 2 * 1500 + 600}

    with tenant_context(femina):
        role = Role.objects.create(tenant=femina, name="Clerk", permissions=["reports.view"])
        user = User.objects.create_user("c@femina.test", "a-long-password", full_name="C")
        Membership.objects.create(tenant=femina, user=user, role=role)
    clerk = Browser()
    assert clerk.log_in(email="c@femina.test", password="a-long-password").status_code == 200
    seen = dashboard(clerk)
    assert (seen["profit"], seen["stock"]) == (None, {"units": 3, "valueNpr": None})


def test_slow_movers_are_older_designs_in_stock_with_no_sale_in_30_days(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    assert dashboard(browser)["slowMovers"] == []  # a new design gets 30 days first
    with tenant_context(femina):
        Product.objects.for_tenant(femina).update(created_at=timezone.now() - timedelta(days=40))
    home = dashboard(browser)
    assert [(s["code"], s["onHand"]) for s in home["slowMovers"]] == [("A-12", 4)]
    assert home["slowMoverCount"] == 1

    push(browser, femina, sold(ids["L"], 1, days_ago=10))
    assert dashboard(browser)["slowMovers"] == []


def test_what_customers_owe_and_paid_back_for_those_who_may_see_statements(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    m = variants(browser)["M"]
    sita = customer(browser)
    gita = customer(browser, "Gita Thapa", "9812345678")
    push(browser, femina, on_credit(m, sita["id"]), on_credit(m, gita["id"], 2, cash=1450))
    assert receive(browser, femina, gita["id"], 400).status_code == 200
    assert receive(browser, femina, gita["id"], 100, "QR").status_code == 200
    latest = browser.get(f"/customers/{gita['id']}/ledger").json()["results"][0]["paymentId"]
    reverse = f"/customers/{gita['id']}/payments/{latest}/reverse"
    assert browser.post(reverse, {"reason": "Typed twice"}).status_code == 200
    with tenant_context(femina):
        # Sita's credit was given 40 days ago: it is overdue (Q13).
        CustomerLedgerEntry.objects.for_tenant(femina).filter(customer_id=sita["id"]).update(
            created_at=timezone.now() - timedelta(days=40)
        )

    assert dashboard(browser)["credit"] == {
        "owedNpr": 2450 + 600,
        "overdueNpr": 2450,
        "customersOwing": 2,
        "receivedNpr": 400,
    }
    yesterday = today() - timedelta(days=1)
    assert dashboard(browser, yesterday)["credit"]["receivedNpr"] == 0

    with tenant_context(femina):
        role = Role.objects.create(tenant=femina, name="Clerk", permissions=["reports.view"])
        user = User.objects.create_user("c@femina.test", "a-long-password", full_name="C")
        Membership.objects.create(tenant=femina, user=user, role=role)
    clerk = Browser()
    assert clerk.log_in(email="c@femina.test", password="a-long-password").status_code == 200
    assert dashboard(clerk)["credit"] is None
