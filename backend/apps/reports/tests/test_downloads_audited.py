"""Every Excel file downloaded is written to the audit log (plan §10.2, Phase 3A): which report,
which days, the language and who. A refused download writes nothing."""

from typing import Any

import pytest

from apps.audit.models import AuditLog
from apps.sales.tests.test_push import owner
from apps.tenancy.context import tenant_context

from .test_dashboard import today

pytestmark = pytest.mark.django_db

DOWNLOADS = [
    ("/reports/sales-summary:export", "sales-summary", True),
    ("/reports/payments:export", "payments", True),
    ("/reports/items:export", "items", True),
    ("/reports/purchases:export", "purchases", True),
    ("/reports/slow-movers:export", "slow-movers", False),
    ("/reports/stock-value:export", "stock-value", False),
    ("/cash/book:export", "cash-book", True),
    ("/expenses:export", "expenses", True),
]


@pytest.mark.parametrize(("path", "report", "has_period"), DOWNLOADS)
def test_each_download_is_in_the_audit_log(
    shops: Any, path: str, report: str, has_period: bool
) -> None:
    femina, other = shops
    period = f"firstDay={today()}&lastDay={today()}&" if has_period else ""
    response = owner().get(f"{path}?{period}language=ne")
    assert response.status_code == 200

    with tenant_context(femina):
        entry = AuditLog.objects.for_tenant(femina).get(action="report.downloaded")
    assert entry.actor is not None
    assert entry.actor.email == "owner@femina.test"
    assert (entry.object_type, entry.object_id) == ("report", report)
    assert entry.data == {
        "file": response["Content-Disposition"].split('filename="')[1].rstrip('"'),
        "first_day": today().isoformat(),
        "last_day": today().isoformat(),
        "language": "ne",
    }
    with tenant_context(other):
        assert not AuditLog.objects.for_tenant(other).filter(action="report.downloaded").exists()


def test_a_refused_download_writes_nothing(shops: Any) -> None:
    femina, _ = shops
    assert (
        owner().get("/reports/payments:export?firstDay=2026-12-08&lastDay=2026-12-07").status_code
        == 400
    )
    with tenant_context(femina):
        assert not AuditLog.objects.for_tenant(femina).filter(action="report.downloaded").exists()
