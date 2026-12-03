"""Product photos: real images only, upright, small WebP files, no camera data, per shop."""

import io
from pathlib import Path
from typing import Any

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test.utils import CaptureQueriesContext
from PIL import Image

from apps.catalog.photos import FULL_SIZE, MAX_UPLOAD_BYTES, THUMB_SIZE
from apps.core.testing import Browser

from .test_api import GRID, owner, staff_with, statements

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def media(settings: Any, tmp_path: Path) -> Path:
    """Photos go to a throw-away folder, never to backend/media."""
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


def jpeg(width: int, height: int, *, rotate_tag: int | None = None, gps: bool = False) -> bytes:
    img = Image.new("RGB", (width, height), (122, 31, 43))
    exif = Image.Exif()
    if rotate_tag:
        exif[0x0112] = rotate_tag  # Orientation: 6 = phone held upright, stored sideways
    if gps:
        exif[0x010F] = "PhoneMaker"  # Make: stands in for camera data that must not survive
    out = io.BytesIO()
    img.save(out, "JPEG", exif=exif.tobytes())
    return out.getvalue()


def upload(browser: Browser, product_id: str, content: bytes, **fields: str) -> Any:
    file = SimpleUploadedFile("photo.jpg", content, content_type="image/jpeg")
    return browser.upload(f"/products/{product_id}/photos", {"file": file, **fields})


def stored(media: Path, url: str) -> Image.Image:
    return Image.open(media / url.removeprefix("/media/"))


def test_a_phone_photo_becomes_upright_webp_without_camera_data(media: Path, shops: Any) -> None:
    browser = owner()
    product_id = browser.post("/products", GRID).json()["id"]
    # 4000 x 3000 stored sideways with "rotate 90°": the photo is really 3000 wide, 4000 tall.
    response = upload(
        browser, product_id, jpeg(4000, 3000, rotate_tag=6, gps=True), colour="Maroon"
    )
    assert response.status_code == 201, response.json()
    body = response.json()
    assert body["colour"] == "Maroon"
    assert (body["width"], body["height"]) == (1200, FULL_SIZE)  # upright, long side 1600

    image = stored(media, body["url"])
    thumb = stored(media, body["thumbUrl"])
    assert image.format == thumb.format == "WEBP"
    assert max(thumb.size) == THUMB_SIZE
    assert not image.getexif() and not thumb.getexif()  # GPS, phone model and the rest are gone
    assert f"/{shops[0].pk}/" in body["url"]  # each shop has its own folder

    product = browser.get(f"/products/{product_id}").json()
    assert [p["id"] for p in product["photos"]] == [body["id"]]


@pytest.mark.parametrize(
    ("content", "status", "code"),
    [
        (b"MZ\x90\x00 not an image at all", 400, "invalid_image"),
        (b"\x89PNG\r\n\x1a\n truncated", 400, "invalid_image"),
        (b"0" * (MAX_UPLOAD_BYTES + 1), 413, "image_too_large"),
    ],
)
def test_only_real_photos_up_to_5_mb(shops: Any, content: bytes, status: int, code: str) -> None:
    browser = owner()
    product_id = browser.post("/products", GRID).json()["id"]
    response = upload(browser, product_id, content)
    assert (response.status_code, response.json()["code"]) == (status, code)


def test_a_gif_is_refused_even_if_named_jpg(shops: Any) -> None:
    browser = owner()
    product_id = browser.post("/products", GRID).json()["id"]
    gif = io.BytesIO()
    Image.new("RGB", (10, 10)).save(gif, "GIF")
    assert upload(browser, product_id, gif.getvalue()).json()["code"] == "invalid_image"


def test_the_colour_must_be_one_of_the_product(shops: Any) -> None:
    browser = owner()
    product_id = browser.post("/products", GRID).json()["id"]
    response = upload(browser, product_id, jpeg(100, 100), colour="Green")
    assert (response.status_code, response.json()["code"]) == (400, "validation_error")


def test_deleting_a_photo_removes_its_files(media: Path, shops: Any) -> None:
    browser = owner()
    product_id = browser.post("/products", GRID).json()["id"]
    photo = upload(browser, product_id, jpeg(800, 600)).json()
    files = [
        media / photo["url"].removeprefix("/media/"),
        media / photo["thumbUrl"].removeprefix("/media/"),
    ]
    assert all(f.exists() for f in files)

    with pytest.MonkeyPatch.context() as patch:
        # The test database never commits, so run on_commit callbacks at once.
        patch.setattr("django.db.transaction.on_commit", lambda fn, *a, **k: fn())
        assert browser.delete(f"/photos/{photo['id']}").status_code == 204
    assert not any(f.exists() for f in files)
    assert browser.get(f"/products/{product_id}").json()["photos"] == []


def test_another_shop_cannot_add_or_delete_photos(shops: Any) -> None:
    browser = owner()
    product_id = browser.post("/products", GRID).json()["id"]
    photo_id = upload(browser, product_id, jpeg(100, 100)).json()["id"]
    other = Browser(shop="other")
    assert other.log_in(email="x@other.test").status_code == 200
    assert upload(other, product_id, jpeg(100, 100)).status_code == 404
    assert other.delete(f"/photos/{photo_id}").status_code == 404


def test_view_only_staff_cannot_upload(shops: Any) -> None:
    product_id = owner().post("/products", GRID).json()["id"]
    staff = staff_with(shops[0], ["catalog.view"])
    assert upload(staff, product_id, jpeg(100, 100)).status_code == 403


def test_photos_do_not_add_queries_per_product(shops: Any) -> None:
    browser = owner()
    first = browser.post("/products", GRID).json()["id"]
    upload(browser, first, jpeg(100, 100))
    with CaptureQueriesContext(connection) as one:
        browser.get("/products")
    for i in range(4):
        product_id = browser.post("/products", {**GRID, "code": f"P-{i}"}).json()["id"]
        upload(browser, product_id, jpeg(100, 100))
    with CaptureQueriesContext(connection) as five:
        browser.get("/products")
    assert statements(five) == statements(one), "N+1: queries grow with photos"
