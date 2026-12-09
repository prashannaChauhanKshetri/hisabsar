"""The Stock screen's API (2B): the list, corrections by hand and stock counts."""

from typing import Any
from uuid import uuid4

import pytest
from django.db import ProgrammingError, connection, transaction
from django.test.utils import CaptureQueriesContext

from apps.accounts.models import Membership, Role, User
from apps.core.testing import Browser
from apps.inventory.models import StockMovement
from apps.sales.tests.test_push import bill, on_hand, owner, push, variants
from apps.tenancy.context import tenant_context

pytestmark = pytest.mark.django_db


def stock(browser: Browser, query: str = "") -> dict[str, Any]:
    response = browser.get(f"/stock{query}")
    assert response.status_code == 200, response.json()
    page: dict[str, Any] = response.json()
    return page


def adjust(browser: Browser, variant_id: str, qty: int, reason: str, **extra: Any) -> Any:
    body = {"clientUuid": str(uuid4()), "variantId": variant_id, "qtyDelta": qty, "reason": reason}
    return browser.post("/stock/adjustments", {**body, **extra})


def staff(shop: Any, email: str, permissions: list[str]) -> Browser:
    with tenant_context(shop):
        role = Role.objects.create(tenant=shop, name=email, permissions=permissions)
        user = User.objects.create_user(email, "a-long-password", full_name="Staff")
        Membership.objects.create(tenant=shop, user=user, role=role)
    browser = Browser()
    assert browser.log_in(email=email, password="a-long-password").status_code == 200
    return browser


def test_the_list_shows_each_size_and_colour_in_the_shops_size_order(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)  # A-12 Maroon: M (3), L (1)
    page = stock(browser)
    assert page["count"] == 2
    assert [(r["code"], r["size"], r["colour"], r["onHand"]) for r in page["results"]] == [
        ("A-12", "M", "Maroon", 3),
        ("A-12", "L", "Maroon", 1),
    ]
    push(browser, femina, bill(ids["L"]), bill(ids["L"], seq=2))  # L: 1 - 2 = -1
    assert [r["size"] for r in stock(browser, "?show=below")["results"]] == ["L"]
    assert stock(browser, "?show=out")["results"] == []
    barcode = page["results"][0]["barcode"]
    assert [r["size"] for r in stock(browser, f"?search={barcode}")["results"]] == ["M"]
    assert stock(browser, "?search=nothing-like-it")["count"] == 0


def test_the_summary_counts_pieces_and_value_at_cost_only_for_those_who_see_costs(
    shops: Any,
) -> None:
    femina, _ = shops
    browser = owner()
    variants(browser)  # M 3 at 1,500; L 1 at 600
    assert browser.get("/stock/summary").json() == {
        "items": 2,
        "units": 4,
        "low": 0,
        "out": 0,
        "below": 0,
        "valueNpr": 3 * 1500 + 600,
    }
    viewer = staff(femina, "v@femina.test", ["catalog.view"])
    assert viewer.get("/stock/summary").json()["valueNpr"] is None


def test_a_correction_by_hand_is_saved_once_with_its_reason(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    body = {"clientUuid": str(uuid4()), "variantId": ids["M"], "qtyDelta": -1, "reason": "DAMAGED"}
    body["note"] = "Torn sleeve"
    first = browser.post("/stock/adjustments", body)
    assert first.status_code == 200, first.json()
    assert first.json()["onHand"] == 2
    assert browser.post("/stock/adjustments", body).json()["onHand"] == 2  # a retry: no change
    assert on_hand(femina, ids["M"]) == 2

    [movement] = [
        m
        for m in browser.get(f"/variants/{ids['M']}/movements").json()["results"]
        if m["kind"] == "ADJUSTMENT"
    ]
    assert (movement["qtyDelta"], movement["adjustmentReason"], movement["note"]) == (
        -1,
        "DAMAGED",
        "Torn sleeve",
    )
    assert adjust(browser, ids["M"], 1, "FOUND").json()["onHand"] == 3


@pytest.mark.parametrize(
    ("qty", "reason", "note"),
    [(1, "DAMAGED", ""), (2, "LOST", ""), (-1, "FOUND", ""), (1, "OTHER", ""), (0, "OTHER", "x")],
)
def test_a_correction_must_fit_its_reason(shops: Any, qty: int, reason: str, note: str) -> None:
    browser = owner()
    ids = variants(browser)
    assert adjust(browser, ids["M"], qty, reason, note=note).status_code == 400


def test_a_count_corrects_only_what_differs_and_only_what_was_counted(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)  # books: M 3, L 1
    preview = browser.post("/stock/counts/preview", {"variantIds": [ids["M"]]}).json()
    assert [(i["size"], i["onHand"]) for i in preview["items"]] == [("M", 3)]

    body = {
        "clientUuid": str(uuid4()),
        "note": "Front shelf",
        "lines": [{"variantId": ids["M"], "countedQty": 5}],
    }
    posted = browser.post("/stock/counts", body)
    assert posted.status_code == 200, posted.json()
    count = posted.json()
    assert (count["items"], count["counted"], count["expected"], count["changed"]) == (1, 5, 3, 1)
    assert [(line["size"], line["expectedQty"], line["countedQty"]) for line in count["lines"]] == [
        ("M", 3, 5)
    ]
    assert (on_hand(femina, ids["M"]), on_hand(femina, ids["L"])) == (5, 1)  # L was not counted

    again = browser.post("/stock/counts", body).json()  # a retry
    assert again["id"] == count["id"]
    assert on_hand(femina, ids["M"]) == 5
    with tenant_context(femina):
        kinds = StockMovement.objects.for_tenant(femina).filter(kind="COUNT_CORRECTION")
        assert list(kinds.values_list("qty_delta", flat=True)) == [2]

    listed = browser.get("/stock/counts").json()["results"]
    assert [(c["id"], c["note"], c["postedBy"]) for c in listed] == [
        (count["id"], "Front shelf", "Sunita Thapa")
    ]
    assert browser.get(f"/stock/counts/{count['id']}").json()["lines"][0]["countedQty"] == 5


def test_a_count_that_matches_the_books_changes_nothing_but_is_kept(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    body = {"clientUuid": str(uuid4()), "lines": [{"variantId": ids["L"], "countedQty": 1}]}
    assert browser.post("/stock/counts", body).json()["changed"] == 0
    with tenant_context(femina):
        assert not StockMovement.objects.for_tenant(femina).filter(kind="COUNT_CORRECTION").exists()


def test_an_item_is_counted_once_per_count(shops: Any) -> None:
    browser = owner()
    ids = variants(browser)
    line = {"variantId": ids["M"], "countedQty": 1}
    body = {"clientUuid": str(uuid4()), "lines": [line, line]}
    assert browser.post("/stock/counts", body).status_code == 400


def test_another_shops_items_cannot_be_seen_corrected_or_counted(shops: Any) -> None:
    browser = owner()
    ids = variants(browser)
    other = owner("other", "x@other.test")
    assert stock(other)["count"] == 0
    assert adjust(other, ids["M"], -1, "LOST").json()["code"] == "unknown_variant"
    body = {"clientUuid": str(uuid4()), "lines": [{"variantId": ids["M"], "countedQty": 9}]}
    assert other.post("/stock/counts", body).status_code == 400
    posted = browser.post("/stock/counts", {**body, "clientUuid": str(uuid4())}).json()
    assert other.get(f"/stock/counts/{posted['id']}").status_code == 404
    assert other.get("/stock/counts").json()["results"] == []


def test_correcting_and_counting_need_their_own_permissions(shops: Any) -> None:
    femina, _ = shops
    ids = variants(owner())
    viewer = staff(femina, "v@femina.test", ["catalog.view"])
    assert stock(viewer)["count"] == 2
    assert adjust(viewer, ids["M"], -1, "LOST").status_code == 403
    assert viewer.get("/stock/counts").status_code == 403
    body = {"clientUuid": str(uuid4()), "lines": [{"variantId": ids["M"], "countedQty": 9}]}
    assert viewer.post("/stock/counts", body).status_code == 403


def test_corrections_and_counts_are_append_only_for_the_app(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    adjust(browser, ids["M"], -1, "LOST")
    body = {"clientUuid": str(uuid4()), "lines": [{"variantId": ids["M"], "countedQty": 9}]}
    browser.post("/stock/counts", body)
    statements = [
        "UPDATE inventory_stockadjustment SET qty_delta = 5",
        "DELETE FROM inventory_stockadjustment",
        "UPDATE inventory_stockcountline SET counted_qty = 1",
        "DELETE FROM inventory_stockcountline",
        "DELETE FROM inventory_stockcount",
    ]
    for statement in statements:
        with (
            pytest.raises(ProgrammingError, match="permission denied"),
            transaction.atomic(),
            connection.cursor() as cursor,
        ):
            cursor.execute("SET LOCAL ROLE hisabsar_app")
            cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(femina.id)])
            cursor.execute(statement)


def test_the_list_takes_the_same_queries_however_many_items(shops: Any) -> None:
    browser = owner()
    variants(browser)
    with CaptureQueriesContext(connection) as few:
        stock(browser)
    for code in ("B-1", "B-2", "B-3"):
        browser.post(
            "/products",
            {
                "code": code,
                "name": "Rayon kurtha",
                "variants": [
                    {"size": s, "colour": "Pink", "priceNpr": 1650, "openingQty": 2}
                    for s in ("S", "M", "L")
                ],
            },
        )
    with CaptureQueriesContext(connection) as many:
        assert stock(browser)["count"] == 11
    assert len(many) == len(few), "N+1: queries grow with items"


def test_the_list_shows_cost_only_to_those_who_see_costs(shops: Any) -> None:
    femina, _ = shops
    variants(owner())
    assert [r["costNpr"] for r in stock(owner())["results"]] == [1500, 600]
    viewer = staff(femina, "v@femina.test", ["catalog.view"])
    assert [r["costNpr"] for r in stock(viewer)["results"]] == [None, None]
