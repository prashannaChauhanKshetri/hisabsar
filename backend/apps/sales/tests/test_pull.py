"""GET /sync/pull: the counter's offline copy of the catalog, in pages, per shop, without costs."""

import io
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test.utils import CaptureQueriesContext
from PIL import Image

from apps.core.testing import Browser
from apps.sales import selectors
from apps.tenancy.models import Tenant

from .test_push import GRID, bill, owner, push, register_id, variants

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def no_lag(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tests read what they just wrote; the lag has its own test."""
    monkeypatch.setattr(selectors, "PULL_LAG", timedelta(0))


@pytest.fixture(autouse=True)
def media(settings: Any, tmp_path: Path) -> Path:
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


def pull(browser: Browser, shop: Tenant, cursor: str = "") -> dict[str, Any]:
    response = browser.get(f"/sync/pull?register={register_id(shop)}&cursor={cursor}")
    assert response.status_code == 200, response.json()
    body: dict[str, Any] = response.json()
    return body


def pull_all(browser: Browser, shop: Tenant, cursor: str = "") -> tuple[dict[str, list[Any]], str]:
    """Follow hasMore to the end, as the device does."""
    rows: dict[str, list[Any]] = {"categories": [], "products": [], "variants": [], "stock": []}
    while True:
        page = pull(browser, shop, cursor)
        for kind, found in rows.items():
            found.extend(page[kind])
        cursor = page["cursor"]
        if not page["hasMore"]:
            return rows, cursor


def test_a_first_pull_brings_everything_needed_to_sell_without_costs(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    page = pull(browser, femina)

    assert [c["name"] for c in page["categories"]][:2] == ["Indian Kurtha", "Pakistani Kurtha"]
    assert {o["value"] for o in page["options"]} >= {"S", "M", "Maroon"}
    [product] = page["products"]
    assert (product["code"], product["thumbUrl"]) == ("A-12", None)
    assert {v["id"] for v in page["variants"]} == set(ids.values())
    assert all("costNpr" not in v for v in page["variants"])
    assert {(s["variantId"], s["onHand"]) for s in page["stock"]} == {(ids["M"], 3), (ids["L"], 1)}
    assert (page["shop"]["billPrefix"], page["shop"]["vatMode"]) == ("FEM", "none")
    assert (page["billSequences"], page["hasMore"]) == ([], False)


def test_the_next_pull_brings_only_what_changed(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    cursor = pull(browser, femina)["cursor"]

    nothing = pull(browser, femina, cursor)
    assert [nothing[k] for k in ("categories", "options", "products", "variants", "stock")] == [
        [],
        [],
        [],
        [],
        [],
    ]

    push(browser, femina, bill(ids["M"]))
    browser.patch(f"/variants/{ids['M']}", {"priceNpr": 2600, "priceReason": "New season"})
    changed = pull(browser, femina, nothing["cursor"])
    assert [(v["id"], v["priceNpr"]) for v in changed["variants"]] == [(ids["M"], 2600)]
    assert [(s["variantId"], s["onHand"]) for s in changed["stock"]] == [(ids["M"], 2)]
    # The device learns the highest bill number the server has seen for its counter.
    assert changed["billSequences"] == [{"fiscalYearBs": "8384", "lastSeq": 1}]


def test_large_catalogs_come_in_pages_without_gaps_or_repeats(
    shops: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    femina, _ = shops
    browser = owner()
    made = set()
    for n in range(3):
        body = browser.post("/products", {**GRID, "code": f"P-{n}"}).json()
        made |= {v["id"] for v in body["variants"]}
    monkeypatch.setattr(selectors, "PULL_PAGE_SIZE", 2)
    assert pull(browser, femina)["hasMore"] is True

    rows, _ = pull_all(browser, femina)
    sent = [v["id"] for v in rows["variants"]]
    assert sorted(sent) == sorted(made)  # all six, each once
    assert len(rows["products"]) == 3


def test_a_new_photo_makes_the_product_come_again_with_its_tile_picture(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    product_id = browser.post("/products", GRID).json()["id"]
    cursor = pull(browser, femina)["cursor"]

    out = io.BytesIO()
    Image.new("RGB", (800, 1000), (122, 31, 43)).save(out, "JPEG")
    photo = SimpleUploadedFile("kurta.jpg", out.getvalue(), content_type="image/jpeg")
    assert browser.upload(f"/products/{product_id}/photos", {"file": photo}).status_code == 201

    [product] = pull(browser, femina, cursor)["products"]
    assert product["thumbUrl"].endswith("-thumb.webp")


def test_changes_from_the_last_seconds_wait_for_the_next_pull(
    shops: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A write still committing may carry an earlier time than one already visible; the lag keeps
    the cursor from stepping over it."""
    femina, _ = shops
    browser = owner()
    variants(browser)
    monkeypatch.setattr(selectors, "PULL_LAG", timedelta(minutes=1))
    page = pull(browser, femina)
    assert (page["products"], page["variants"]) == ([], [])
    monkeypatch.setattr(selectors, "PULL_LAG", timedelta(0))
    assert len(pull(browser, femina, page["cursor"])["products"]) == 1


def test_queries_do_not_grow_with_the_catalog(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    browser.post("/products", GRID)
    with CaptureQueriesContext(connection) as one:
        pull(browser, femina)
    for n in range(4):
        browser.post("/products", {**GRID, "code": f"Q-{n}"})
    with CaptureQueriesContext(connection) as five:
        assert len(pull(browser, femina)["products"]) == 5
    assert len(five.captured_queries) == len(one.captured_queries)


def test_each_shop_pulls_only_its_own_rows(shops: Any) -> None:
    femina, other = shops
    owner().post("/products", GRID)
    other_owner = owner(shop="other", email="x@other.test")
    page = pull(other_owner, other)
    assert (page["products"], page["variants"], page["stock"]) == ([], [], [])
    assert page["shop"]["name"] == "Other"
    # Another shop's counter is refused, as if it did not exist.
    response = other_owner.get(f"/sync/pull?register={register_id(femina)}")
    assert (response.status_code, response.json()["code"]) == (400, "unknown_register")


@pytest.mark.parametrize("query", ["", "register=not-a-uuid", "register={r}&cursor=garbage"])
def test_a_missing_counter_or_a_broken_cursor_is_refused(shops: Any, query: str) -> None:
    femina, _ = shops
    response = owner().get(f"/sync/pull?{query.format(r=register_id(femina))}")
    assert response.status_code == 400
    assert response.json()["code"] in {"unknown_register", "validation_error"}


def test_only_people_who_sell_can_pull(shops: Any) -> None:
    femina, _ = shops
    assert Browser().get(f"/sync/pull?register={register_id(femina)}").status_code in {401, 403}
