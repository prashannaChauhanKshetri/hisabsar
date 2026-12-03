"""Reads for selling: the counters a device can be, and whether the bill series has started."""

from django.db.models import QuerySet

from apps.tenancy.models import Register, Tenant

from .models import Sale


def bill_prefix_locked(tenant: Tenant) -> bool:
    """The prefix is part of every bill number, so it is fixed once the first bill exists (S2)."""
    return Sale.objects.for_tenant(tenant).exists()


def active_registers(tenant: Tenant) -> QuerySet[Register]:
    return (
        Register.objects.for_tenant(tenant)
        .filter(is_active=True)
        .select_related("outlet")
        .order_by("code")
    )
