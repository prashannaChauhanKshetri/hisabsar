"""Writing audit entries. The only way rows get into the audit log."""

from typing import Any

from django.http import HttpRequest

from apps.accounts.models import User
from apps.tenancy.models import Tenant

from .models import AuditLog


def record(
    *,
    tenant: Tenant,
    actor: User | None,
    action: str,
    request: HttpRequest | None = None,
    object_type: str = "",
    object_id: str = "",
    **data: Any,
) -> AuditLog:
    """Append one audit entry. IP and browser come from the request when there is one."""
    entry: AuditLog = AuditLog.objects.create(
        tenant=tenant,
        actor=actor,
        action=action,
        object_type=object_type,
        object_id=object_id,
        data=data,
        # REMOTE_ADDR is the real client only behind a proxy that sets it (Caddy, Phase 0c).
        ip=request.META.get("REMOTE_ADDR") if request else None,
        user_agent=(request.META.get("HTTP_USER_AGENT", "") if request else "")[:300],
    )
    return entry
