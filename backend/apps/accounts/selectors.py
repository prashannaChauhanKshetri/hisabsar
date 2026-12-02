"""Reads for accounts. Every read names its shop (plan §6)."""

from apps.tenancy.models import Tenant

from .models import Membership, User


def active_membership(user: User, tenant: Tenant) -> Membership | None:
    """The user's active membership in this shop, or None. Role, user and shop come in the same
    query: the session response needs all three (no extra query per /auth/me)."""
    membership: Membership | None = (
        Membership.objects.for_tenant(tenant)
        .select_related("role", "user", "tenant")
        .filter(user=user, is_active=True, user__is_active=True)
        .first()
    )
    return membership
