"""The online catalog's owner side (Phase 4.1): its settings, choosing products, TikTok links."""

from typing import Any

import pytest

from apps.audit.models import AuditLog
from apps.catalog.models import Product
from apps.catalog.online import catalog_settings, is_tiktok_url, whatsapp_number
from apps.core.testing import Browser
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Tenant

from .test_api import GRID, owner, staff_with

pytestmark = pytest.mark.django_db


def test_off_until_the_owner_turns_it_on_with_prices_shown(shops: Any) -> None:
    body = owner().get("/catalog/settings").json()
    assert body == {"on": False, "prices": "show", "whatsapp": "", "tiktok": "", "shownCount": 0}


def test_the_owner_changes_the_settings_and_it_is_audited(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    response = browser.patch(
        "/catalog/settings",
        {
            "on": True,
            "prices": "ask",
            "whatsapp": "+977 985-8021234",
            "tiktok": "https://www.tiktok.com/@femina.kurtha",
        },
    )
    assert response.status_code == 200, response.json()
    assert response.json() == {
        "on": True,
        "prices": "ask",
        "whatsapp": "9858021234",  # kept as ten digits
        "tiktok": "https://www.tiktok.com/@femina.kurtha",
        "shownCount": 0,
    }
    femina.refresh_from_db()
    assert catalog_settings(femina).prices == "ask"
    with tenant_context(femina):
        entry = AuditLog.objects.get(action=AuditLog.Action.CATALOG_SETTINGS_UPDATED)
    assert entry.data["fields"] == ["on", "prices", "tiktok", "whatsapp"]

    # Sending the same again changes nothing and writes no second entry.
    browser.patch("/catalog/settings", {"prices": "ask"})
    with tenant_context(femina):
        assert AuditLog.objects.filter(action=AuditLog.Action.CATALOG_SETTINGS_UPDATED).count() == 1


@pytest.mark.parametrize(
    ("field", "value", "code"),
    [
        ("whatsapp", "081-520123", "whatsapp_invalid"),  # a landline: WhatsApp cannot reach it
        ("whatsapp", "985802", "whatsapp_invalid"),
        ("tiktok", "http://www.tiktok.com/@femina", "tiktok_invalid"),  # not https
        ("tiktok", "https://www.tiktok.com.evil.test/@femina", "tiktok_invalid"),
        ("tiktok", "https://instagram.com/femina", "tiktok_invalid"),
        ("prices", "maybe", "invalid_choice"),
    ],
)
def test_refuses_what_customers_could_not_use(
    shops: Any, field: str, value: str, code: str
) -> None:
    response = owner().patch("/catalog/settings", {field: value})
    assert response.status_code == 400
    assert response.json()["errors"][0]["code"] == code


def test_each_shop_has_its_own_settings(shops: Any) -> None:
    owner().patch("/catalog/settings", {"on": True, "tiktok": "https://vm.tiktok.com/ZS123/"})
    other = Browser("other")
    assert other.log_in(email="x@other.test").status_code == 200
    body = other.get("/catalog/settings").json()
    assert body["on"] is False
    assert body["tiktok"] == ""


def test_seeing_needs_catalog_view_and_changing_needs_catalog_edit(shops: Any) -> None:
    femina, _ = shops
    viewer = staff_with(femina, ["catalog.view"])
    assert viewer.get("/catalog/settings").status_code == 200
    assert viewer.patch("/catalog/settings", {"on": True}).status_code == 403
    assert staff_with_none(femina).get("/catalog/settings").status_code == 403
    assert Browser().get("/catalog/settings").status_code in (401, 403)


def staff_with_none(shop: Tenant) -> Browser:
    with tenant_context(shop):
        from apps.accounts.models import Membership, Role, User

        role = Role.objects.create(tenant=shop, name="Nothing", permissions=[])
        user = User.objects.create_user("none@femina.test", "a-long-password", full_name="None")
        Membership.objects.create(tenant=shop, user=user, role=role)
    browser = Browser()
    assert browser.log_in(email="none@femina.test", password="a-long-password").status_code == 200
    return browser


def test_choose_products_with_a_tiktok_video_and_list_only_those(shops: Any) -> None:
    browser = owner()
    product = browser.post("/products", GRID).json()
    assert product["showOnline"] is False
    assert product["tiktokUrl"] == ""

    response = browser.patch(
        f"/products/{product['id']}",
        {"showOnline": True, "tiktokUrl": " https://www.tiktok.com/@femina/video/7312 "},
    )
    assert response.status_code == 200, response.json()
    assert response.json()["tiktokUrl"] == "https://www.tiktok.com/@femina/video/7312"

    shown = browser.get("/products?online=true").json()["results"]
    assert [p["code"] for p in shown] == ["A-12"]
    hidden = browser.get("/products?online=false").json()["results"]
    assert "A-12" not in [p["code"] for p in hidden]
    assert browser.get("/catalog/settings").json()["shownCount"] == 1

    # A product taken off sale leaves the catalog's count, though still chosen.
    browser.patch(f"/products/{product['id']}", {"isActive": False})
    assert browser.get("/catalog/settings").json()["shownCount"] == 0

    bad = browser.patch(f"/products/{product['id']}", {"tiktokUrl": "https://youtu.be/x"})
    assert bad.status_code == 400
    assert bad.json()["errors"][0]["code"] == "tiktok_invalid"
    cleared = browser.patch(f"/products/{product['id']}", {"tiktokUrl": ""})
    assert cleared.json()["tiktokUrl"] == ""


def test_another_shop_never_sees_or_counts_these_products(shops: Any) -> None:
    femina, _ = shops
    product = owner().post("/products", {**GRID, "showOnline": True}).json()
    other = Browser("other")
    assert other.log_in(email="x@other.test").status_code == 200
    codes = [p["code"] for p in other.get("/products?online=true").json()["results"]]
    assert "A-12" not in codes
    assert other.patch(f"/products/{product['id']}", {"showOnline": False}).status_code == 404
    with tenant_context(femina):
        assert Product.objects.get(pk=product["id"]).show_online is True


@pytest.mark.parametrize(
    ("link", "ok"),
    [
        ("https://www.tiktok.com/@femina", True),
        ("https://tiktok.com/@femina/video/1", True),
        ("https://vt.tiktok.com/ZS1/", True),
        ("https://m.tiktok.com/v/1.html", True),
        ("https://tiktok.com.np/@femina", False),
        ("https://eviltiktok.com/@femina", False),
        ("javascript:alert(1)", False),
        ("", False),
    ],
)
def test_only_links_on_tiktoks_own_site(link: str, ok: bool) -> None:
    assert is_tiktok_url(link) is ok


def test_whatsapp_numbers_are_nepali_mobiles() -> None:
    assert whatsapp_number("+977 985-8021234") == "9858021234"
    assert whatsapp_number("00977 9741234567") == "9741234567"
    assert whatsapp_number("081520123") is None
    assert whatsapp_number("1234567890") is None
