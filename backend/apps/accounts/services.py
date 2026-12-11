"""Logging in and out (ADR 0011: email + password, no 2FA for now), and setting up a new shop."""

from django.contrib.auth import authenticate, login, logout
from django.db import transaction
from django.db.models import F
from django.http import HttpRequest

from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.catalog.models import Category, OptionValue
from apps.core.problems import ProblemError
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Outlet, Register, Tenant

from . import permission_codes
from .models import Membership, Role, User
from .selectors import active_membership

INVALID_CREDENTIALS = ProblemError(
    status_code=401, code="invalid_credentials", title="Email or password is wrong"
)


def log_in(request: HttpRequest, *, tenant: Tenant, email: str, password: str) -> Membership:
    """Check the password and the membership in *this* shop, then start a session.

    A wrong password, an unknown email and "no access to this shop" all get the same answer, so
    nobody can probe which accounts exist or where. A locked-out email + IP pair is refused before
    the password is checked; django-axes' middleware then answers 429 account_locked.
    """
    # username=: django-axes keys its failure count and its lock check on this credential, so both
    # must see the same value (with email= the lock check saw username=None and never locked).
    user = authenticate(request, username=email.strip().lower(), password=password)
    if not isinstance(user, User):
        raise INVALID_CREDENTIALS
    membership = active_membership(user, tenant)
    if membership is None:
        raise INVALID_CREDENTIALS

    login(request, user)  # new session id and CSRF token (prevents session fixation)
    record(tenant=tenant, actor=user, action=AuditLog.Action.LOGIN, request=request)
    return membership


def log_out(request: HttpRequest, *, tenant: Tenant) -> None:
    """End the session. Safe to call when already logged out."""
    user = request.user
    if isinstance(user, User):
        record(tenant=tenant, actor=user, action=AuditLog.Action.LOGOUT, request=request)
    logout(request)


def log_out_everywhere(request: HttpRequest, *, tenant: Tenant) -> None:
    """End every session of this person, on every device, this one too (plan §10.2, Q23).

    Raising the generation changes the check each session carries, so each one is refused at its
    next request. A paired counter stays paired (that is the device, not the person), and bills
    waiting on it are kept and sent once someone logs in there again.
    """
    user = request.user
    assert isinstance(user, User)  # noqa: S101 (the view lets only members in)
    User.objects.filter(pk=user.pk).update(session_generation=F("session_generation") + 1)
    record(tenant=tenant, actor=user, action=AuditLog.Action.LOGOUT_EVERYWHERE, request=request)
    logout(request)


# What a small clothing shop starts with, so "Add product" has sizes and colours to pick from.
STARTER_SIZES = ["S", "M", "L", "XL", "XXL", "Free size"]
STARTER_COLOURS = [
    ("Black", "#1F1F1F"),
    ("White", "#F4F2EE"),
    ("Maroon", "#7A1F2B"),
    ("Navy", "#1F2A44"),
    ("Pink", "#E58FA8"),
    ("Green", "#2E6B4F"),
]
# (name, Nepali name). Femina sells kurtha only: Indian, Pakistani, Pathani and the like (owner,
# 2026-12-08; no saree, no leggings); the order here is the order of the category chips on Sell.
STARTER_CATEGORIES = [
    ("Indian Kurtha", "भारतीय कुर्था"),
    ("Pakistani Kurtha", "पाकिस्तानी कुर्था"),
    ("Pathani Kurtha", "पठानी कुर्था"),
]


@transaction.atomic
def set_up_shop(
    *, slug: str, name: str, owner_email: str, owner_name: str, password: str, starter: bool
) -> Tenant:
    """The shop, its main outlet, two counters, the Owner role and the owner; safe to run again.

    An existing owner keeps their password. With `starter`, the sizes, colours and kurtha categories
    above are added too (the owner can change them in Settings).
    """
    tenant, _ = Tenant.objects.update_or_create(slug=slug, defaults={"name": name})
    # Per-shop tables are under row-level security, even for the owner role (FORCE).
    with tenant_context(tenant):
        outlet = Outlet.objects.for_tenant(tenant).filter(is_default=True).first()
        if outlet is None:
            outlet = Outlet.objects.create(tenant=tenant, name="Main shop", is_default=True)
        # tenant= on every *_or_create: they do not copy the for_tenant() filter into a new row
        # (row-level security refuses such rows, which is how this was caught). Two counters, so
        # the counter computer and a phone can sell at the same time.
        for code, counter in (("R1", "Counter 1"), ("R2", "Counter 2")):
            Register.objects.for_tenant(tenant).get_or_create(
                tenant=tenant, code=code, defaults={"outlet": outlet, "name": counter}
            )
        role, _ = Role.objects.for_tenant(tenant).update_or_create(
            tenant=tenant,
            name="Owner",
            defaults={"is_system": True, "permissions": list(permission_codes.OWNER)},
        )
        email = owner_email.strip().lower()
        user = User.objects.filter(email=email).first()
        if user is None:
            user = User.objects.create_user(email, password, full_name=owner_name)
        Membership.objects.for_tenant(tenant).update_or_create(
            tenant=tenant, user=user, defaults={"role": role, "is_active": True}
        )
        if starter:
            options = OptionValue.objects.for_tenant(tenant)
            for order, size in enumerate(STARTER_SIZES):
                options.get_or_create(
                    tenant=tenant, kind="size", value=size, defaults={"sort_order": order}
                )
            for order, (colour, hex_colour) in enumerate(STARTER_COLOURS):
                options.get_or_create(
                    tenant=tenant,
                    kind="colour",
                    value=colour,
                    defaults={"hex": hex_colour, "sort_order": order},
                )
            for order, (category, name_ne) in enumerate(STARTER_CATEGORIES):
                Category.objects.for_tenant(tenant).update_or_create(
                    tenant=tenant,
                    name=category,
                    defaults={"name_ne": name_ne, "sort_order": order},
                )
    return tenant
