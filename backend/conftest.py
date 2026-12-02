"""Shared pytest fixtures. App-specific fixtures live next to their tests."""

import pytest
from django.core.management import call_command

from apps.tenancy.models import Tenant


@pytest.fixture
def shops(db: None) -> tuple[Tenant, Tenant]:
    """Femina (owner@femina.test) and a second shop (x@other.test), both seeded like the demo."""
    call_command("seed_demo", verbosity=0)
    call_command(
        "seed_demo",
        "--slug",
        "other",
        "--name",
        "Other",
        "--owner-email",
        "x@other.test",
        verbosity=0,
    )
    return Tenant.objects.get(slug="femina"), Tenant.objects.get(slug="other")
