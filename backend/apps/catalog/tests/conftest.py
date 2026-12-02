from collections.abc import Iterator

import pytest

from apps.tenancy.context import tenant_context
from apps.tenancy.models import Tenant


@pytest.fixture
def shop(db: None) -> Iterator[Tenant]:
    """Femina, with the request-like tenant context active for the whole test."""
    tenant = Tenant.objects.create(slug="femina", name="Femina")
    with tenant_context(tenant):
        yield tenant
