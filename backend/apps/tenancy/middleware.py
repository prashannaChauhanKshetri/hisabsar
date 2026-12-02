"""Resolve the shop from the Host header and scope the whole request to it (plan §6)."""

from collections.abc import Callable

from django.db import transaction
from django.http import HttpRequest, HttpResponse

from apps.core.problems import problem_response

from .context import activate_tenant
from .hosts import tenant_slug_from_host
from .models import Tenant

# Probes answer for the server, not for a shop.
NO_TENANT_PATHS = frozenset({"/api/v1/health", "/api/v1/ready"})


class TenantMiddleware:
    """SECURITY: the tenant comes from the host only, never from a body, header or query string.

    The transaction is opened here, not by ATOMIC_REQUESTS: that one wraps only the view, so a
    tenant set in middleware would be outside it and lost. The view's own atomic block nests inside
    this one as a savepoint, so the setting covers everything the view does.
    """

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        if request.path in NO_TENANT_PATHS:
            return self.get_response(request)

        slug = tenant_slug_from_host(request.get_host())
        tenant = (
            Tenant.objects.filter(slug=slug, status=Tenant.Status.ACTIVE).first() if slug else None
        )
        if tenant is None:
            # Unknown and suspended shops look the same from outside: no information leak.
            return problem_response(404, "tenant_not_found", "Shop not found")

        request.tenant = tenant  # type: ignore[attr-defined]
        with transaction.atomic():
            activate_tenant(tenant.id)
            return self.get_response(request)
