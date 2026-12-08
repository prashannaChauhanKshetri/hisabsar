"""Purchases by supplier (2E, R6): bills dated in the period, what was paid in it, owed now."""

from datetime import timedelta
from io import BytesIO
from typing import Any
from uuid import uuid4

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from openpyxl import load_workbook

from apps.accounts.models import Membership, Role, User
from apps.core.testing import Browser
from apps.purchasing.tests.test_purchases_api import buy, supplier
from apps.sales.tests.test_push import owner, variants
from apps.tenancy.context import tenant_context

from .test_dashboard import today

pytestmark = pytest.mark.django_db


def week() -> str:
    return f"firstDay={today() - timedelta(days=6)}&lastDay={today()}"


def pay(browser: Browser, supplier_id: str, amount: int, method: str = "QR") -> None:
    body = {"clientUuid": str(uuid4()), "amountNpr": amount, "method": method, "paidOn": today()}
    response = browser.post(f"/suppliers/{supplier_id}/payments", body)
    assert response.status_code == 200, response.json()


def test_purchases_paid_and_owed_per_supplier(shops: Any) -> None:
    browser = owner()
    ids = variants(browser)
    surat = supplier(browser)["id"]
    delhi = supplier(browser, "Delhi Kurtha House")["id"]

    # Surat: this week a bill with VAT, part paid; an older bill; a bill entered and cancelled.
    buy(browser, surat, [(ids["M"], 3, 1155)], withVat=True, paidNpr=2000, paidBy="BANK")
    buy(
        browser,
        surat,
        [(ids["L"], 2, 500)],
        refNo="4400",
        billedOn=str(today() - timedelta(days=40)),
    )
    wrong = buy(browser, surat, [(ids["M"], 1, 1000)], refNo="4472")
    assert browser.post(f"/purchases/{wrong['id']}/cancel", {"reason": "Wrong"}).status_code == 200
    # Delhi: bought before this week, paid this week.
    buy(
        browser,
        delhi,
        [(ids["L"], 6, 500)],
        refNo="D-9",
        billedOn=str(today() - timedelta(days=20)),
    )
    pay(browser, delhi, 1000)

    found = browser.get(f"/reports/purchases?{week()}").json()
    rows = [{k: v for k, v in r.items() if k != "key"} for r in found["rows"]]
    assert rows == [
        {
            "name": "Surat Textiles",
            "purchases": 1,
            "pieces": 3,
            "subtotalNpr": 3465,
            "vatNpr": 450,
            "totalNpr": 3915,
            "paidNpr": 2000,
            "owedNpr": 3915 - 2000 + 1000,  # the older bill is still owed; the cancelled one not
        },
        {
            "name": "Delhi Kurtha House",
            "purchases": 0,
            "pieces": 0,
            "subtotalNpr": 0,
            "vatNpr": 0,
            "totalNpr": 0,
            "paidNpr": 1000,
            "owedNpr": 2000,
        },
    ]
    total = found["total"]
    assert (total["purchases"], total["totalNpr"], total["paidNpr"], total["owedNpr"]) == (
        1,
        3915,
        3000,
        4915,
    )

    # A reversed payment was not paid.
    ledger = browser.get(f"/suppliers/{delhi}/ledger").json()["results"]
    reverse = f"/suppliers/{delhi}/payments/{ledger[0]['paymentId']}/reverse"
    assert browser.post(reverse, {"reason": "Paid twice"}).status_code == 200
    assert [r["name"] for r in browser.get(f"/reports/purchases?{week()}").json()["rows"]] == [
        "Surat Textiles"
    ]

    sheet = load_workbook(BytesIO(browser.get(f"/reports/purchases:export?{week()}").content))
    values: list[list[Any]] = [[c.value for c in r] for r in sheet.active.iter_rows()]  # type: ignore[union-attr]
    heading = next(i for i, r in enumerate(values) if r[0] == "Supplier")
    assert values[heading] == [
        "Supplier",
        "Purchases",
        "Pieces",
        "Before VAT",
        "VAT",
        "Total",
        "Paid in the period",
        "Owed now",
    ]
    assert values[heading + 1] == ["Surat Textiles", 1, 3, 3465, 450, 3915, 2000, 2915]


def _clerk(shop: Any, permissions: list[str]) -> Browser:
    with tenant_context(shop):
        role = Role.objects.create(tenant=shop, name="Clerk", permissions=permissions)
        user = User.objects.create_user("c@femina.test", "a-long-password", full_name="C")
        Membership.objects.create(tenant=shop, user=user, role=role)
    clerk = Browser()
    assert clerk.log_in(email="c@femina.test", password="a-long-password").status_code == 200
    return clerk


def test_each_shop_sees_its_own_and_cost_prices_are_needed(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    buy(browser, supplier(browser)["id"], [(variants(browser)["M"], 1, 1000)])
    other = owner("other", "x@other.test")
    found = other.get(f"/reports/purchases?{week()}").json()
    assert (found["rows"], found["total"]["totalNpr"]) == ([], 0)
    assert other.get(f"/reports/purchases:export?{week()}").status_code == 200

    clerk = _clerk(femina, ["reports.view"])  # may not see cost prices
    assert clerk.get(f"/reports/purchases?{week()}").status_code == 403
    assert clerk.get(f"/reports/purchases:export?{week()}").status_code == 403


def test_the_period_is_checked(shops: Any) -> None:
    query = f"firstDay={today()}&lastDay={today() - timedelta(days=1)}"
    assert owner().get(f"/reports/purchases?{query}").status_code == 400
    assert owner().get(f"/reports/purchases:export?{query}").status_code == 400


def test_queries_do_not_grow_with_suppliers_or_bills(shops: Any) -> None:
    browser = owner()
    ids = variants(browser)
    buy(browser, supplier(browser)["id"], [(ids["M"], 1, 1000)])
    with CaptureQueriesContext(connection) as few:
        browser.get(f"/reports/purchases?{week()}")
    for n in range(4):
        made = supplier(browser, f"Wholesaler {n}")["id"]
        buy(browser, made, [(ids["M"], 1, 1000), (ids["L"], 2, 500)], refNo=f"W-{n}")
        pay(browser, made, 500)
    with CaptureQueriesContext(connection) as many:
        assert len(browser.get(f"/reports/purchases?{week()}").json()["rows"]) == 5
    assert len(many) == len(few), "N+1: queries grow with suppliers or bills"
