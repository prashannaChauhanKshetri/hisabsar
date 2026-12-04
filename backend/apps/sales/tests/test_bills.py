"""GET /sales and /sales/{id}: finding a bill, its details, isolation per shop, constant queries."""

from typing import Any
from uuid import uuid4

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.accounts.models import Membership, Role, User
from apps.core.testing import Browser
from apps.tenancy.context import tenant_context

from .test_push import bill, owner, push, variants

pytestmark = pytest.mark.django_db


def numbers(browser: Any, query: str = "") -> list[str]:
    response = browser.get(f"/sales{query}")
    assert response.status_code == 200, response.json()
    return [b["billNo"][-6:] for b in response.json()["results"]]


def test_bills_are_listed_by_the_time_on_the_bill(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    m = variants(browser)["M"]
    # Bill 2 was made the day before, on a counter that was offline, and arrives last.
    push(browser, femina, bill(m, 1), bill(m, 3, billedAt="2026-12-03T11:00:00+05:45"))
    push(browser, femina, bill(m, 2, billedAt="2026-12-02T11:00:00+05:45"))
    assert numbers(browser) == ["000003", "000001", "000002"]

    [first, *_] = browser.get("/sales").json()["results"]
    assert (first["itemCount"], first["totalNpr"]) == (1, 2450)
    assert first["soldBy"]
    assert [p["method"] for p in first["payments"]] == ["CASH"]


def test_days_are_nepal_days(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    m = variants(browser)["M"]
    push(
        browser,
        femina,
        bill(m, 1, billedAt="2026-12-02T23:59:00+05:45"),
        bill(m, 2, billedAt="2026-12-03T00:00:00+05:45"),  # still 2 December in UTC
        bill(m, 3, billedAt="2026-12-03T23:59:00+05:45"),
        bill(m, 4, billedAt="2026-12-04T00:00:00+05:45"),
    )
    assert numbers(browser, "?firstDay=2026-12-03&lastDay=2026-12-03") == ["000003", "000002"]
    assert numbers(browser, "?lastDay=2026-12-02") == ["000001"]
    assert browser.get("/sales?firstDay=yesterday").status_code == 400


def test_a_bill_is_found_by_number_also_the_one_on_the_customers_paper(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    m = variants(browser)["M"]
    push(browser, femina, bill(m, 7))
    push(browser, femina, bill(m, 7))  # the same number from another device: becomes 8
    assert numbers(browser, "?search=000008") == ["000008"]
    assert sorted(numbers(browser, "?search=fem-r1-8384-000007")) == ["000007", "000008"]
    assert numbers(browser, "?search=000123") == []


def test_filter_by_payment_counts_a_split_bill_once(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    m = variants(browser)["M"]
    split = [{"method": "CASH", "amountNpr": 450}, {"method": "QR_STATIC", "amountNpr": 2000}]
    push(browser, femina, bill(m, 1), bill(m, 2, payments=split))
    assert numbers(browser, "?method=CASH") == ["000002", "000001"]
    assert numbers(browser, "?method=QR_STATIC") == ["000002"]
    [found] = browser.get("/sales?method=QR_STATIC").json()["results"]
    assert found["itemCount"] == 1


def test_a_bill_shows_what_was_sold_even_after_the_product_changes(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    product = browser.post(
        "/products",
        {
            "code": "A-12",
            "name": "Cotton Kurta Set",
            "nameNe": "सुती कुर्ता सेट",
            "variants": [{"size": "M", "colour": "Maroon", "priceNpr": 2450, "costNpr": 1500}],
        },
    ).json()
    [result] = push(browser, femina, bill(product["variants"][0]["id"]))
    browser.patch(f"/products/{product['id']}", {"name": "New name", "nameNe": "नयाँ"})

    body = browser.get(f"/sales/{result['saleId']}").json()
    [line] = body["lines"]
    assert (line["productName"], line["productNameNe"]) == ("Cotton Kurta Set", "सुती कुर्ता सेट")
    assert (line["size"], line["qty"], line["unitPriceNpr"]) == ("M", 1, 2450)
    assert "1500" not in str(body)  # never the cost price
    assert body["payments"] == [
        {"method": "CASH", "amountNpr": 2450, "tenderedNpr": 2500, "changeNpr": 50}
    ]
    assert body["shop"]["billPrefix"] == "FEM"


def test_another_shop_sees_none_of_it(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    [result] = push(browser, femina, bill(variants(browser)["M"]))
    stranger = owner("other", "x@other.test")
    assert numbers(stranger) == []
    assert stranger.get(f"/sales/{result['saleId']}").status_code == 404
    assert browser.get(f"/sales/{uuid4()}").status_code == 404


def test_staff_without_sales_create_cannot_look_up_bills(shops: Any) -> None:
    femina, _ = shops
    with tenant_context(femina):
        role = Role.objects.create(tenant=femina, name="Viewer", permissions=["catalog.view"])
        user = User.objects.create_user("v@femina.test", "a-long-password", full_name="V")
        Membership.objects.create(tenant=femina, user=user, role=role)
    browser = Browser()
    assert browser.log_in(email="v@femina.test", password="a-long-password").status_code == 200
    assert browser.get("/sales").status_code == 403
    assert browser.get(f"/sales/{uuid4()}").status_code == 403


def test_queries_do_not_grow_with_the_number_of_bills(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    m = variants(browser)["M"]
    push(browser, femina, bill(m, 1))
    with CaptureQueriesContext(connection) as one:
        numbers(browser)
    push(browser, femina, *(bill(m, seq) for seq in range(2, 12)))
    with CaptureQueriesContext(connection) as eleven:
        assert len(numbers(browser)) == 11
    assert len(eleven) == len(one)
