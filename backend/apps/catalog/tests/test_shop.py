"""The public catalog pages (Phase 4.2): only what the owner chose, only public fields."""

from typing import Any
from urllib.parse import unquote

import pytest
from django.core.cache import cache
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext

from apps.catalog import shop_views
from apps.catalog.models import Variant
from apps.catalog.shop import format_npr
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Tenant

from .test_api import GRID, owner

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _fresh_rate_limit() -> None:
    cache.clear()


def visit(path: str, shop: str = "femina") -> Any:
    return Client(HTTP_HOST=f"{shop}.localhost").get(path)


def turn_on(**settings: Any) -> Any:
    browser = owner()
    assert browser.patch("/catalog/settings", {"on": True, **settings}).status_code == 200
    return browser


def chosen(browser: Any, **extra: Any) -> dict[str, Any]:
    response = browser.post("/products", {**GRID, "showOnline": True, **extra})
    assert response.status_code == 201, response.json()
    return dict(response.json())


def test_npr_is_written_in_lakhs() -> None:
    assert format_npr(950, "en") == "NPR 950"
    assert format_npr(125000, "en") == "NPR 1,25,000"
    assert format_npr(10_000_000, "en") == "NPR 1,00,00,000"
    assert format_npr(2450, "ne") == "NPR २,४५०"


def test_switched_off_it_is_not_there(shops: Any) -> None:
    chosen(owner())
    assert visit("/shop").status_code == 404
    assert visit("/shop/A-12").status_code == 404


def test_it_shows_only_what_the_owner_chose_and_only_public_fields(shops: Any) -> None:
    browser = turn_on()
    product = chosen(browser)
    browser.post("/products", {**GRID, "code": "B-7", "name": "Hidden Kurtha"})

    page = visit("/shop")
    assert page.status_code == 200
    assert page["Cache-Control"] == "public, max-age=60"
    html = page.content.decode()
    assert "Cotton Kurta Set" in html and "NPR 2,450" in html
    assert "Hidden Kurtha" not in html

    detail = visit("/shop/A-12").content.decode()
    for secret in ["1,500", "1500", *(v["barcode"] for v in product["variants"])]:
        assert secret not in html and secret not in detail
    assert visit("/shop/B-7").status_code == 404  # not chosen


def test_sizes_and_colours_in_stock_and_the_whatsapp_question(shops: Any) -> None:
    turn_on(whatsapp="9858021234", tiktok="https://www.tiktok.com/@femina.kurtha")
    browser = owner()
    product = chosen(browser)
    video = {"tiktokUrl": "https://www.tiktok.com/@femina.kurtha/video/1"}
    assert browser.patch(f"/products/{product['id']}", video).status_code == 200

    html = visit("/shop/A-12?colour=Maroon&size=M").content.decode()
    # Only Maroon M has stock (3); L and Navy are shown, but cannot be chosen. No count anywhere.
    assert 'href="/shop/A-12?colour=Maroon"' in html  # tapping M again un-chooses it
    assert "not in stock" in html
    assert ">3<" not in html
    assert "https://www.tiktok.com/@femina.kurtha/video/1" in html
    ask = html.split('href="https://wa.me/9779858021234?text=')[1].split('"')[0]
    question = unquote(ask.replace("+", " ").replace("&amp;", "&"))
    assert (
        question
        == "Hello, is Cotton Kurta Set (M, Maroon) available? http://femina.localhost/shop/A-12"
    )


def test_ask_for_price_hides_prices_and_sold_out_is_said(shops: Any) -> None:
    turn_on(prices="ask")
    chosen(owner(), code="C-3", variants=[{"size": "M", "colour": "Navy", "priceNpr": 3100}])

    html = visit("/shop").content.decode()
    assert "3,100" not in html and "Ask for price" in html
    assert "Sold out" in html
    nepali = visit("/shop?lang=ne").content.decode()
    assert "सकियो" in nepali and 'lang="ne"' in nepali


def test_another_shops_product_is_never_shown(shops: Any) -> None:
    _, other = shops
    chosen(turn_on())
    other.settings = {**other.settings, "catalog_on": True}
    other.save(update_fields=["settings"])
    assert visit("/shop/A-12", shop="other").status_code == 404
    assert "Cotton Kurta Set" not in visit("/shop", shop="other").content.decode()


def test_a_product_no_longer_on_sale_leaves_the_page(shops: Any) -> None:
    femina, _ = shops
    product = chosen(turn_on())
    with tenant_context(femina):
        Variant.objects.filter(product_id=product["id"]).update(is_active=False)
    assert "Cotton Kurta Set" not in visit("/shop").content.decode()
    owner().patch(f"/products/{product['id']}", {"isActive": False})
    assert visit("/shop/A-12").status_code == 404


def test_too_many_pages_from_one_address_wait_a_minute(
    shops: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    turn_on()
    monkeypatch.setattr(shop_views, "RATE_LIMIT", 2)
    assert [visit("/shop").status_code for _ in range(3)] == [200, 200, 429]


def test_the_list_does_not_grow_with_the_products(shops: Any) -> None:
    browser = turn_on()
    chosen(browser)

    def count() -> int:
        cache.clear()
        with CaptureQueriesContext(connection) as queries:
            assert visit("/shop").status_code == 200
        return len(queries)

    first = count()
    for code in ("D-1", "D-2", "D-3"):
        chosen(browser, code=code)
    assert count() == first


def test_unknown_tenant_is_still_refused(shops: Any) -> None:
    assert visit("/shop", shop="nobody").status_code == 404
    assert Tenant.objects.filter(slug="nobody").count() == 0
