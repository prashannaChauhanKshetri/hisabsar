"""Catalog API end to end: permissions, shop isolation, query counts, money rules."""

from typing import Any

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.accounts.models import Membership, Role, User
from apps.audit.models import AuditLog
from apps.core.testing import Browser
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Tenant

pytestmark = pytest.mark.django_db

GRID = {
    "code": "A-12",
    "name": "Cotton Kurta Set",
    "variants": [
        {"size": "M", "colour": "Maroon", "priceNpr": 2450, "costNpr": 1500, "openingQty": 3},
        {"size": "L", "colour": "Maroon", "priceNpr": 2450, "costNpr": 1500},
        {"size": "M", "colour": "Navy", "priceNpr": 2450},
    ],
}


def owner() -> Browser:
    browser = Browser()
    assert browser.log_in().status_code == 200
    return browser


def staff_with(shop: Tenant, permissions: list[str]) -> Browser:
    """A second person in Femina whose role has only `permissions`."""
    with tenant_context(shop):
        role = Role.objects.create(tenant=shop, name="Limited", permissions=permissions)
        user = User.objects.create_user("staff@femina.test", "a-long-password", full_name="Staff")
        Membership.objects.create(tenant=shop, user=user, role=role)
    browser = Browser()
    assert browser.log_in(email="staff@femina.test", password="a-long-password").status_code == 200
    return browser


def statements(queries: CaptureQueriesContext) -> int:
    return sum(1 for q in queries if not q["sql"].startswith(("SAVEPOINT", "RELEASE SAVEPOINT")))


def test_create_a_product_from_the_size_colour_grid(shops: Any) -> None:
    response = owner().post("/products", GRID)
    assert response.status_code == 201, response.json()
    body = response.json()
    variants = {(v["size"], v["colour"]): v for v in body["variants"]}
    assert set(variants) == {("M", "Maroon"), ("L", "Maroon"), ("M", "Navy")}
    assert variants[("M", "Maroon")]["onHand"] == 3  # opening stock from the grid
    assert variants[("M", "Navy")]["onHand"] == 0
    assert variants[("M", "Maroon")]["costNpr"] == 1500  # the owner may see costs
    assert all(v["barcode"].isdigit() and len(v["barcode"]) == 8 for v in body["variants"])


def test_fabric_is_kept_trimmed_and_can_be_changed(shops: Any) -> None:
    browser = owner()
    created = browser.post("/products", {**GRID, "fabric": "  Cotton "}).json()
    assert created["fabric"] == "Cotton"
    changed = browser.patch(f"/products/{created['id']}", {"fabric": "Lawn"})
    assert changed.status_code == 200 and changed.json()["fabric"] == "Lawn"
    assert browser.post("/products", {**GRID, "code": "B-1"}).json()["fabric"] == ""
    too_long = browser.post("/products", {**GRID, "code": "B-2", "fabric": "x" * 61})
    assert too_long.status_code == 400


def test_list_search_by_name_code_fabric_or_barcode(shops: Any) -> None:
    browser = owner()
    barcode = browser.post("/products", {**GRID, "fabric": "Rayon"}).json()["variants"][0][
        "barcode"
    ]
    browser.post("/products", {**GRID, "code": "D-03", "name": "Georgette Dupatta"})
    for term in ("kurta", "A-12", "rayon", barcode):
        names = [p["name"] for p in browser.get(f"/products?search={term}").json()["results"]]
        assert names == ["Cotton Kurta Set"], term


def test_products_switched_off_are_listed_on_their_own(shops: Any) -> None:
    browser = owner()
    product_id = browser.post("/products", GRID).json()["id"]
    browser.post("/products", {**GRID, "code": "D-03", "name": "Georgette Dupatta"})
    assert browser.patch(f"/products/{product_id}", {"isActive": False}).status_code == 200

    def names(query: str) -> list[str]:
        return [p["name"] for p in browser.get(f"/products{query}").json()["results"]]

    assert names("") == ["Georgette Dupatta"]
    assert names("?active=false") == ["Cotton Kurta Set"]


def test_list_is_paginated_with_a_cursor(shops: Any) -> None:
    browser = owner()
    for i in range(3):
        browser.post("/products", {**GRID, "code": f"A-{i}"})
    first = browser.get("/products?limit=2").json()
    assert len(first["results"]) == 2 and first["next"]
    second = browser.get(first["next"]).json()
    assert len(second["results"]) == 1 and second["next"] is None


def test_list_query_count_does_not_grow_with_products(shops: Any) -> None:
    browser = owner()
    browser.post("/products", GRID)
    with CaptureQueriesContext(connection) as one:
        browser.get("/products")
    for i in range(5):
        browser.post("/products", {**GRID, "code": f"B-{i}"})
    with CaptureQueriesContext(connection) as six:
        browser.get("/products")
    assert statements(six) == statements(one), "N+1: queries grow with the number of products"


def test_another_shop_cannot_see_or_change_femina_products(shops: Any) -> None:
    product_id = owner().post("/products", GRID).json()["id"]
    other = Browser(shop="other")
    assert other.log_in(email="x@other.test").status_code == 200
    assert other.get(f"/products/{product_id}").status_code == 404
    assert other.get("/products").json()["results"] == []
    patched = other.patch(f"/products/{product_id}", {"name": "hijacked"})
    assert patched.status_code == 404


def test_view_only_staff_cannot_create_and_cannot_see_costs(shops: tuple[Tenant, Tenant]) -> None:
    owner().post("/products", GRID)
    staff = staff_with(shops[0], ["catalog.view"])
    assert staff.post("/products", {**GRID, "code": "Z-1"}).status_code == 403
    variant = staff.get("/products").json()["results"][0]["variants"][0]
    assert "costNpr" not in variant


def test_price_change_needs_prices_edit_and_is_kept_in_history(
    shops: tuple[Tenant, Tenant],
) -> None:
    browser = owner()
    variant = browser.post("/products", GRID).json()["variants"][0]
    response = browser.patch(
        f"/variants/{variant['id']}", {"priceNpr": 2650, "priceReason": "New stock"}
    )
    assert response.status_code == 200
    assert response.json()["priceNpr"] == 2650

    history = browser.get(f"/variants/{variant['id']}/price-changes").json()["results"]
    assert [(h["oldPriceNpr"], h["newPriceNpr"], h["reason"]) for h in history] == [
        (2450, 2650, "New stock")
    ]
    assert history[0]["changedBy"] == "Sunita Thapa"
    with tenant_context(shops[0]):
        audit = AuditLog.objects.for_tenant(shops[0]).get(action="price.changed")
    assert audit.object_id == variant["id"]
    assert audit.data == {"old_price_npr": 2450, "new_price_npr": 2650, "reason": "New stock"}

    editor = staff_with(shops[0], ["catalog.view", "catalog.edit"])
    denied = editor.patch(f"/variants/{variant['id']}", {"priceNpr": 1})
    assert denied.status_code == 403


def test_price_history_is_one_query_and_stays_in_its_shop(shops: Any) -> None:
    browser = owner()
    variant_id = browser.post("/products", GRID).json()["variants"][0]["id"]
    for price in (2500, 2600, 2700):
        browser.patch(f"/variants/{variant_id}", {"priceNpr": price, "priceReason": "x"})
    with CaptureQueriesContext(connection) as three:
        browser.get(f"/variants/{variant_id}/price-changes")
    browser.patch(f"/variants/{variant_id}", {"priceNpr": 2800})
    with CaptureQueriesContext(connection) as four:
        browser.get(f"/variants/{variant_id}/price-changes")
    assert statements(four) == statements(three), "N+1: queries grow with the history"

    other = Browser(shop="other")
    assert other.log_in(email="x@other.test").status_code == 200
    assert other.get(f"/variants/{variant_id}/price-changes").status_code == 404


def test_duplicates_answer_409_with_a_code(shops: Any) -> None:
    browser = owner()
    browser.post("/products", GRID)
    assert browser.post("/products", GRID).json()["code"] == "product_code_taken"
    assert browser.post("/categories", {"name": "Shawl"}).status_code == 201
    assert browser.post("/categories", {"name": "Shawl"}).json()["code"] == "already_exists"
    assert browser.post("/options", {"kind": "size", "value": "3XL"}).status_code == 201
    assert browser.post("/options", {"kind": "size", "value": "3XL"}).status_code == 409


def test_a_product_needs_at_least_one_variant(shops: Any) -> None:
    response = owner().post("/products", {**GRID, "variants": []})
    assert response.status_code == 400
    assert {e["field"] for e in response.json()["errors"]} == {"variants"}


def test_stock_ledger_of_a_variant(shops: Any) -> None:
    browser = owner()
    variants = browser.post("/products", GRID).json()["variants"]
    medium_maroon = next(v for v in variants if (v["size"], v["colour"]) == ("M", "Maroon"))
    ledger = browser.get(f"/variants/{medium_maroon['id']}/movements").json()
    assert [(m["kind"], m["qtyDelta"]) for m in ledger["results"]] == [("OPENING", 3)]


def test_a_product_without_a_design_code_gets_the_next_one(shops: Any) -> None:
    browser = owner()
    no_code = {**GRID, "code": ""}
    first = browser.post("/products", no_code).json()
    second = browser.post("/products", {k: v for k, v in GRID.items() if k != "code"}).json()
    assert (first["code"], second["code"]) == ("D-0001", "D-0002")
    assert browser.post("/products", {**GRID, "code": "D-0007"}).status_code == 201
    assert browser.post("/products", no_code).json()["code"] == "D-0008"
