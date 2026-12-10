"""Plan §11, Phase 3B: every API read runs the same number of queries however much the shop has.

Each GET endpoint is called once with a small shop and again after more bills, customers on
credit, suppliers, purchases, expenses, corrections and counts. If the second call needs more
queries, something is fetched once per row (an "N+1"). A new GET endpoint must be added to READS,
or the first test fails: that is how every read gets a query-count check.
"""

from datetime import timedelta
from typing import Any
from uuid import uuid4

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import URLPattern, URLResolver, get_resolver

from apps.cashbook.tests.test_cash_book import add_expense, two_days
from apps.core.testing import Browser
from apps.parties.tests.test_customers_api import customer, on_credit, receive
from apps.purchasing.tests.test_purchases_api import buy, supplier
from apps.reports.tests.test_dashboard import sold, today
from apps.reports.tests.test_purchases_report import pay
from apps.sales.tests.test_push import owner, push, register_id
from apps.tenancy.models import Tenant

pytestmark = pytest.mark.django_db

# Every GET endpoint, by its URL pattern. None: no database rows to grow (a probe, a blank file).
READS: dict[str, str | None] = {
    "api/v1/health": None,
    "api/v1/ready": None,
    "api/v1/products/import/template": None,
    "api/v1/auth/me": "/auth/me",
    "api/v1/options": "/options",
    "api/v1/catalog/settings": "/catalog/settings",
    "api/v1/categories": "/categories",
    "api/v1/products": "/products",
    "api/v1/products/<uuid:product_id>": "/products/{product}",
    "api/v1/variants/<uuid:variant_id>/movements": "/variants/{variant}/movements",
    "api/v1/variants/<uuid:variant_id>/price-changes": "/variants/{variant}/price-changes",
    "api/v1/sales": "/sales",
    "api/v1/sales/<uuid:sale_id>": "/sales/{sale}",
    "api/v1/sync/pull": "/sync/pull",
    "api/v1/shop": "/shop",
    "api/v1/shop/brand": "/shop/brand",
    "api/v1/registers": "/registers",
    "api/v1/cash/day": "/cash/day",
    "api/v1/cash/days": "/cash/days",
    "api/v1/cash/days/<uuid:day_id>": "/cash/days/{day}",
    "api/v1/cash/book": "/cash/book",
    "api/v1/cash/book:export": "/cash/book:export",
    "api/v1/cash/book/<uuid:day_id>": "/cash/book/{day}",
    "api/v1/expenses": "/expenses",
    "api/v1/expenses:export": "/expenses:export",
    "api/v1/stock": "/stock",
    "api/v1/stock/summary": "/stock/summary",
    "api/v1/stock/counts": "/stock/counts",
    "api/v1/stock/counts/<uuid:count_id>": "/stock/counts/{count}",
    "api/v1/reports/dashboard": "/reports/dashboard",
    "api/v1/reports/sales-summary": "/reports/sales-summary",
    "api/v1/reports/sales-summary:export": "/reports/sales-summary:export",
    "api/v1/reports/payments": "/reports/payments",
    "api/v1/reports/payments:export": "/reports/payments:export",
    "api/v1/reports/items": "/reports/items",
    "api/v1/reports/items:export": "/reports/items:export",
    "api/v1/reports/slow-movers": "/reports/slow-movers",
    "api/v1/reports/slow-movers:export": "/reports/slow-movers:export",
    "api/v1/reports/stock-value": "/reports/stock-value",
    "api/v1/reports/stock-value:export": "/reports/stock-value:export",
    "api/v1/reports/purchases": "/reports/purchases",
    "api/v1/reports/purchases:export": "/reports/purchases:export",
    "api/v1/suppliers": "/suppliers",
    "api/v1/suppliers/<uuid:supplier_id>": "/suppliers/{supplier}",
    "api/v1/suppliers/<uuid:supplier_id>/ledger": "/suppliers/{supplier}/ledger",
    "api/v1/purchases": "/purchases",
    "api/v1/purchases/<uuid:purchase_id>": "/purchases/{purchase}",
    "api/v1/customers": "/customers",
    "api/v1/customers/<uuid:customer_id>": "/customers/{customer}",
    "api/v1/customers/<uuid:customer_id>/ledger": "/customers/{customer}/ledger",
    "api/v1/customers/<uuid:customer_id>/bills": "/customers/{customer}/bills",
}


def _gets(patterns: list[URLPattern | URLResolver], prefix: str = "") -> list[str]:
    found: list[str] = []
    for p in patterns:
        if isinstance(p, URLResolver):
            found += _gets(p.url_patterns, prefix + str(p.pattern))
            continue
        view = getattr(p.callback, "cls", None) or getattr(p.callback, "view_class", None)
        if view is not None and hasattr(view, "get"):
            found.append(prefix + str(p.pattern))
    return found


def test_every_read_is_in_the_query_budget() -> None:
    assert sorted(_gets(get_resolver().url_patterns)) == sorted(READS)


def _queries(browser: Browser, path: str) -> int:
    with CaptureQueriesContext(connection) as queries:
        response = browser.get(path)
    assert response.status_code == 200, (path, response.content[:300])
    return sum(not q["sql"].startswith(("SAVEPOINT", "RELEASE SAVEPOINT")) for q in queries)


def _more(browser: Browser, shop: Tenant, ids: dict[str, str], round_: int) -> None:
    """More of everything the reads list: bills, credit, suppliers, purchases, expenses, counts."""
    base = 100 * round_
    push(browser, shop, *(sold(ids[size], base + i) for i, size in enumerate(("M", "L", "M"))))
    for n in range(2):
        buyer = customer(browser, f"Customer {base + n}", f"98580{base + n:05d}")
        push(browser, shop, on_credit(ids["L"], buyer["id"], base + 10 + n))
        assert receive(browser, shop, buyer["id"], 500).status_code == 200
        seller = supplier(browser, f"Supplier {base + n}")
        buy(browser, seller["id"], [(ids["M"], 2, 1000), (ids["L"], 1, 1100)])
        pay(browser, seller["id"], 500, "BANK")
        assert add_expense(browser, 300 + n, whatFor="TEA").status_code == 200
    body = {
        "clientUuid": str(uuid4()),
        "note": "",
        "lines": [{"variantId": ids["M"], "countedQty": 9}],
    }
    assert browser.post("/stock/counts", body).status_code == 200


def test_reads_do_not_grow_with_the_data(shops: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    # The counter's pull leaves out the last 5 s of changes. Off here, so both measurements see the
    # same kinds of rows: otherwise a product too new for the first one skips its photo query, and
    # the second one, slower, finds an extra query that is not growth (seen 2026-12-10).
    monkeypatch.setattr("apps.sales.selectors.PULL_LAG", timedelta(0))
    femina, _ = shops
    browser = owner()
    day, _ = two_days(browser, femina)  # makes product A-12, sizes M and L

    def first(path: str) -> str:
        return str(browser.get(path).json()["results"][0]["id"])

    product = first("/products?search=A-12")
    ids = {v["size"]: v["id"] for v in browser.get(f"/products/{product}").json()["variants"]}
    _more(browser, femina, ids, 1)

    found = {
        "product": product,
        "variant": ids["M"],
        "sale": first("/sales"),
        "day": day,
        "count": first("/stock/counts"),
        "supplier": first("/suppliers"),
        "purchase": first("/purchases"),
        "customer": first("/customers"),
    }
    register = register_id(femina)
    query = f"?firstDay={today()}&lastDay={today()}&registerId={register}&register={register}"
    paths = [p.format(**found) + query for p in READS.values() if p is not None]

    for path in paths:  # once to warm up (first-use lookups), then counted
        _queries(browser, path)
    small = {path: _queries(browser, path) for path in paths}
    _more(browser, femina, ids, 2)
    _more(browser, femina, ids, 3)
    large = {path: _queries(browser, path) for path in paths}

    grew = {path: (small[path], large[path]) for path in paths if large[path] > small[path]}
    assert grew == {}
