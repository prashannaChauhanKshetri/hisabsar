"""Settings → Shop: details on the bill, VAT, the bill prefix, the logo and the counters (1C.2)."""

import io
from pathlib import Path
from typing import Any

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test.utils import CaptureQueriesContext
from PIL import Image

from apps.audit.models import AuditLog
from apps.core.testing import Browser
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Outlet, Register, Tenant

from .test_push import bill, owner, push, variants

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def media(settings: Any, tmp_path: Path) -> Path:
    """Logos go to a throw-away folder, never to backend/media."""
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


def png_with_transparency(width: int = 1200, height: int = 600) -> SimpleUploadedFile:
    img = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    img.paste((178, 144, 65, 255), (100, 100, 500, 500))
    out = io.BytesIO()
    img.save(out, "PNG")
    return SimpleUploadedFile("logo.png", out.getvalue(), content_type="image/png")


def stored(media: Path, url: str) -> Path:
    return media / url.removeprefix("/media/")


def test_a_new_shop_starts_without_vat_and_with_a_prefix_from_its_address(shops: Any) -> None:
    body = owner().get("/shop").json()
    assert body["name"] == "Femina"
    assert (body["vatMode"], body["vatRateBp"]) == ("none", 1300)
    assert (body["billPrefix"], body["billPrefixLocked"]) == ("FEM", False)
    assert (body["billFooter"], body["logoUrl"]) == ("", None)


def test_details_are_saved_trimmed_and_audited(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    response = browser.patch(
        "/shop",
        {
            "address": "  Dhamboji, Nepalgunj ",
            "phone": "081-520000",
            "billFooter": "Thank you!",
            "billPrefix": "fm",
        },
    )
    assert response.status_code == 200, response.json()
    body = response.json()
    assert (body["address"], body["phone"]) == ("Dhamboji, Nepalgunj", "081-520000")
    assert (body["billFooter"], body["billPrefix"]) == ("Thank you!", "FM")
    entry = AuditLog.objects.for_tenant(femina).get(action=AuditLog.Action.SHOP_UPDATED)
    assert entry.data["fields"] == ["address", "bill_footer", "bill_prefix", "phone"]
    # Sending the same values again changes nothing and logs nothing.
    browser.patch("/shop", {"phone": "081-520000"})
    assert AuditLog.objects.for_tenant(femina).filter(action="shop.updated").count() == 1


@pytest.mark.parametrize(
    "change",
    [{"name": "  "}, {"panVatNo": "12345"}, {"billPrefix": "F-1"}, {"vatRateBp": 5001}],
)
def test_bad_values_are_refused(shops: Any, change: dict[str, Any]) -> None:
    response = owner().patch("/shop", change)
    assert response.status_code == 400
    assert response.json()["code"] == "validation_error"


def test_vat_needs_the_shops_pan(shops: Any) -> None:
    browser = owner()
    refused = browser.patch("/shop", {"vatMode": "added"})
    assert (refused.status_code, refused.json()["code"]) == (400, "pan_required")
    allowed = browser.patch("/shop", {"vatMode": "added", "panVatNo": "609876543"})
    assert allowed.status_code == 200
    assert allowed.json()["vatMode"] == "added"
    # The PAN cannot then be cleared while VAT is on.
    cleared = browser.patch("/shop", {"panVatNo": ""})
    assert cleared.json()["code"] == "pan_required"


def test_the_bill_prefix_is_fixed_once_a_bill_exists(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    push(browser, femina, bill(variants(browser)["M"]))
    assert browser.get("/shop").json()["billPrefixLocked"] is True
    refused = browser.patch("/shop", {"billPrefix": "FMN"})
    assert (refused.status_code, refused.json()["code"]) == (409, "bill_prefix_locked")
    assert browser.patch("/shop", {"billPrefix": "FEM", "phone": "1"}).status_code == 200


def test_a_logo_is_kept_small_with_its_transparency_and_shown_everywhere(
    shops: Any, media: Path, django_capture_on_commit_callbacks: Any
) -> None:
    browser = owner()
    response = browser.upload("/shop/logo", {"file": png_with_transparency()})
    assert response.status_code == 200, response.json()
    url = response.json()["logoUrl"]
    with Image.open(stored(media, url)) as logo:
        assert (logo.format, logo.mode) == ("WEBP", "RGBA")
        assert max(logo.size) == 400
    # The top bar (session) and the login page (public) both get it.
    assert browser.get("/auth/me").json()["tenant"]["logoUrl"] == url
    assert Browser().get("/shop/brand").json() == {"name": "Femina", "logoUrl": url}

    # Old files are deleted once the change is committed.
    with django_capture_on_commit_callbacks(execute=True):
        replaced = browser.upload("/shop/logo", {"file": png_with_transparency()})
    replaced = replaced.json()["logoUrl"]
    assert replaced != url
    assert not stored(media, url).exists()  # the old file is gone

    with django_capture_on_commit_callbacks(execute=True):
        assert browser.delete("/shop/logo").json()["logoUrl"] is None
    assert not stored(media, replaced).exists()
    assert Browser().get("/shop/brand").json()["logoUrl"] is None


def test_a_file_that_is_not_a_picture_is_refused(shops: Any) -> None:
    fake = SimpleUploadedFile("logo.png", b"not a picture", content_type="image/png")
    response = owner().upload("/shop/logo", {"file": fake})
    assert (response.status_code, response.json()["code"]) == (400, "invalid_image")


def test_registers_lists_the_shops_active_counters(shops: Any) -> None:
    femina, _ = shops
    with tenant_context(femina):
        outlet = Outlet.objects.for_tenant(femina).get()
        Register.objects.create(
            tenant=femina, outlet=outlet, code="R9", name="Old", is_active=False
        )
    browser = owner()
    body = browser.get("/registers").json()
    assert [(r["code"], r["outletName"]) for r in body] == [
        ("R1", "Main shop"),
        ("R2", "Main shop"),
    ]

    # More counters, same number of queries (the outlet comes with each register).
    with CaptureQueriesContext(connection) as one:
        browser.get("/registers")
    with tenant_context(femina):
        for code in ("R3", "R4"):
            Register.objects.create(tenant=femina, outlet=outlet, code=code, name=code)
    with CaptureQueriesContext(connection) as three:
        assert len(browser.get("/registers").json()) == 4
    assert len(three.captured_queries) == len(one.captured_queries)


def test_each_shop_sees_and_changes_only_its_own_settings(shops: Any) -> None:
    femina, other = shops
    owner().patch("/shop", {"billFooter": "Femina only"})
    other_owner = owner(shop="other", email="x@other.test")
    assert other_owner.get("/shop").json()["billFooter"] == ""
    # A Femina login does not work on the other shop's address, so it cannot touch its settings.
    assert Browser(shop="other").log_in().status_code != 200
    register_ids = {r["id"] for r in other_owner.get("/registers").json()}
    with tenant_context(femina):
        femina_ids = {
            str(pk) for pk in Register.objects.for_tenant(femina).values_list("pk", flat=True)
        }
        assert not femina_ids & register_ids
    other.refresh_from_db()
    assert other.settings.get("bill_footer") is None


def test_only_members_with_settings_edit_reach_shop_settings(shops: Any) -> None:
    visitor = Browser()
    assert visitor.get("/shop").status_code in {401, 403}
    assert visitor.patch("/shop", {"name": "Hacked"}).status_code in {401, 403}
    assert visitor.upload("/shop/logo", {"file": png_with_transparency()}).status_code in {
        401,
        403,
    }
    assert visitor.get("/registers").status_code in {401, 403}
    assert Tenant.objects.get(slug="femina").name == "Femina"
