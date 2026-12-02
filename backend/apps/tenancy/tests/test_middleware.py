import pytest
from django.test import Client

from apps.tenancy.models import Tenant

pytestmark = [pytest.mark.django_db, pytest.mark.urls("apps.tenancy.tests.urls")]


def test_scopes_the_request_to_the_shop_in_the_host(two_shops: tuple[Tenant, Tenant]) -> None:
    femina, _ = two_shops
    response = Client().get("/api/v1/whoami", HTTP_HOST="femina.localhost:5173")
    assert response.status_code == 200
    # Both the app and PostgreSQL (row-level security) see the same shop.
    assert response.json() == {"tenant": "femina", "db_tenant": str(femina.id)}


def test_ignores_any_tenant_sent_by_the_client(two_shops: tuple[Tenant, Tenant]) -> None:
    _, other = two_shops
    response = Client().get(
        f"/api/v1/whoami?tenant={other.slug}",
        HTTP_HOST="femina.localhost",
        HTTP_X_TENANT=other.slug,
    )
    assert response.json()["tenant"] == "femina"


@pytest.mark.parametrize("host", ["nosuchshop.localhost", "localhost", "app.localhost"])
def test_unknown_or_missing_shop_is_a_404_problem(host: str) -> None:
    response = Client().get("/api/v1/whoami", HTTP_HOST=host)
    assert response.status_code == 404
    assert response["Content-Type"] == "application/problem+json"
    assert response.json()["code"] == "tenant_not_found"


def test_suspended_shop_looks_the_same_as_an_unknown_one(two_shops: tuple[Tenant, Tenant]) -> None:
    femina, _ = two_shops
    Tenant.objects.filter(pk=femina.pk).update(status=Tenant.Status.SUSPENDED)
    response = Client().get("/api/v1/whoami", HTTP_HOST="femina.localhost")
    assert response.json()["code"] == "tenant_not_found"


def test_health_probe_needs_no_shop() -> None:
    assert Client().get("/api/v1/health", HTTP_HOST="localhost").status_code == 200
