"""Logging in and out (ADR 0011: email + password, no 2FA for now)."""

from django.contrib.auth import authenticate, login, logout
from django.db.models import F
from django.http import HttpRequest

from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.core.problems import ProblemError
from apps.tenancy.models import Tenant

from .models import Membership, User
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
