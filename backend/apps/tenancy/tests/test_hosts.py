import pytest

from apps.tenancy.hosts import tenant_slug_from_host


@pytest.mark.parametrize(
    ("host", "slug"),
    [
        ("femina.hisabsar.com", "femina"),
        ("FEMINA.hisabsar.com", "femina"),
        ("femina.localhost:5173", "femina"),
        ("shree-ganesh.hisabsar.com", "shree-ganesh"),
    ],
)
def test_shop_from_subdomain(host: str, slug: str) -> None:
    assert tenant_slug_from_host(host) == slug


@pytest.mark.parametrize(
    "host",
    [
        "hisabsar.com",
        "app.hisabsar.com",
        "www.hisabsar.com",
        "localhost:8000",
        "127.0.0.1",
        "-x.hisabsar.com",
    ],
)
def test_not_a_shop(host: str) -> None:
    assert tenant_slug_from_host(host) is None
