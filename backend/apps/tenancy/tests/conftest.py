import pytest

from apps.tenancy.context import tenant_context
from apps.tenancy.models import Outlet, Tenant


@pytest.fixture
def two_shops(db: None) -> tuple[Tenant, Tenant]:
    """Femina and a second shop, each with one outlet (created inside its own tenant context)."""
    femina = Tenant.objects.create(slug="femina", name="Femina")
    other = Tenant.objects.create(slug="other", name="Other Shop")
    for shop in (femina, other):
        with tenant_context(shop):
            Outlet.objects.create(tenant=shop, name=f"{shop.name} main", is_default=True)
    return femina, other
