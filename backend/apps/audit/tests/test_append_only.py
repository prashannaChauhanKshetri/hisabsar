"""The audit log can only grow (plan §10.2): the app's database role cannot change or delete it."""

import pytest
from django.db import ProgrammingError, connection, transaction

from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.tenancy.context import activate_tenant, tenant_context
from apps.tenancy.models import Tenant

pytestmark = pytest.mark.django_db


@pytest.fixture
def entry() -> AuditLog:
    shop = Tenant.objects.create(slug="femina", name="Femina")
    with tenant_context(shop):
        return record(tenant=shop, actor=None, action=AuditLog.Action.LOGIN)


@pytest.mark.parametrize(
    "sql",
    ["UPDATE audit_auditlog SET action = 'logout'", "DELETE FROM audit_auditlog"],
)
def test_app_role_cannot_change_or_delete_entries(entry: AuditLog, sql: str) -> None:
    with (
        pytest.raises(ProgrammingError, match="permission denied"),
        transaction.atomic(),
        connection.cursor() as cursor,
    ):
        cursor.execute("SET LOCAL ROLE hisabsar_app")
        activate_tenant(entry.tenant_id)
        cursor.execute(sql)


def test_app_role_can_add_entries(entry: AuditLog) -> None:
    with transaction.atomic(), connection.cursor() as cursor:
        cursor.execute("SET LOCAL ROLE hisabsar_app")
        activate_tenant(entry.tenant_id)
        cursor.execute(
            "INSERT INTO audit_auditlog (id, tenant_id, action, object_type, object_id, data, "
            "user_agent, created_at, updated_at) "
            "VALUES (gen_random_uuid(), %s, 'logout', '', '', '{}', '', now(), now())",
            [entry.tenant_id],
        )
        cursor.execute("SELECT count(*) FROM audit_auditlog")
        assert cursor.fetchone() == (2,)
