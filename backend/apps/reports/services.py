"""Writes for reports. Reports only read, except for one thing: every Excel file downloaded is
written to the audit log (plan §10.2), because a file leaves the shop with its figures."""

from django.http import HttpRequest

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.audit.services import record

from .exports import Export


def record_download(request: HttpRequest, export: Export) -> None:
    """One audit entry per file: which report, which days, in which language, by whom."""
    user = request.user
    record(
        tenant=export.tenant,
        actor=user if isinstance(user, User) else None,
        action=AuditLog.Action.REPORT_DOWNLOADED,
        request=request,
        object_type="report",
        object_id=export.report,
        file=export.filename,
        first_day=export.first_day.isoformat(),
        last_day=export.last_day.isoformat(),
        language=export.language,
    )
