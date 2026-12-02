"""DRF permissions. Every view declares one (plan §10.1; a test enforces it)."""

from typing import Any

from rest_framework.exceptions import NotAuthenticated
from rest_framework.permissions import BasePermission
from rest_framework.request import Request

from .models import Membership, User
from .selectors import active_membership


def membership_of(request: Request) -> Membership | None:
    """The logged-in user's active membership in the request's shop, looked up once per request."""
    cached: Membership | None = getattr(request, "_hs_membership", None)
    if cached is not None:
        return cached
    user = request.user
    tenant = getattr(request, "tenant", None)
    membership = active_membership(user, tenant) if isinstance(user, User) and tenant else None
    request._hs_membership = membership  # type: ignore[attr-defined]
    return membership


class IsMember(BasePermission):
    """Logged in, with an active membership in the shop of this request's host.

    A session without a membership here counts as "not logged in to this shop": 401
    not_authenticated (the app then shows its login screen), not 403.
    """

    def has_permission(self, request: Request, view: Any) -> bool:
        if membership_of(request) is None:
            raise NotAuthenticated
        return True


def HasPerm(code: str) -> type[BasePermission]:  # named like a class: HasPerm("sales.create")
    """Logged in, member of this shop, and the role grants `code`: `HasPerm("sales.create")`."""

    class _HasPerm(BasePermission):
        def has_permission(self, request: Request, view: Any) -> bool:
            membership = membership_of(request)
            return membership is not None and code in membership.role.permissions

    _HasPerm.__name__ = f"HasPerm({code})"
    return _HasPerm


def has_perm(request: Request, code: str) -> bool:
    """For checks inside a view, e.g. "is this user allowed to see cost prices?"."""
    membership = membership_of(request)
    return membership is not None and code in membership.role.permissions


def PermsByMethod(codes: dict[str, str]) -> type[BasePermission]:  # named like a class
    """One permission code per HTTP method: `PermsByMethod({"GET": "catalog.view", ...})`.
    A method that is not listed is refused."""

    class _PermsByMethod(BasePermission):
        def has_permission(self, request: Request, view: Any) -> bool:
            code = codes.get(request.method or "")
            return code is not None and has_perm(request, code)

    _PermsByMethod.__name__ = f"PermsByMethod({codes})"
    return _PermsByMethod
