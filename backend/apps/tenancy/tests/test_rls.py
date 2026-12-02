"""Proof that PostgreSQL itself keeps shops apart (plan §6), not only the application code."""

import pytest
from django.apps import apps
from django.db import DatabaseError, connection, transaction

from apps.tenancy.context import activate_tenant
from apps.tenancy.models import Tenant, TenantModel

APP_ROLE = "hisabsar_app"


def _tenant_tables() -> list[str]:
    return sorted(
        m._meta.db_table
        for m in apps.get_models()
        if issubclass(m, TenantModel) and not m._meta.abstract
    )


def _scalar(sql: str, params: list[str] | None = None) -> object:
    with connection.cursor() as cursor:
        cursor.execute(sql, params or [])
        row = cursor.fetchone()
    return row[0] if row else None


@pytest.mark.django_db
def test_every_tenant_table_has_a_forced_policy() -> None:
    """Fails as soon as someone adds a tenant model and forgets EnableTenantRLS in its migration."""
    tables = _tenant_tables()
    assert tables, "expected at least one tenant table"
    for table in tables:
        enabled, forced = _scalar_row(
            "SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = %s", [table]
        )
        assert (enabled, forced) == (True, True), f"{table}: RLS not enabled and forced"
        policy = _scalar(
            "SELECT count(*) FROM pg_policies WHERE tablename = %s AND policyname = %s",
            [table, "tenant_isolation"],
        )
        assert policy == 1, f"{table}: no tenant_isolation policy"


def _scalar_row(sql: str, params: list[str]) -> tuple[object, ...]:
    with connection.cursor() as cursor:
        cursor.execute(sql, params)
        row = cursor.fetchone()
    assert row is not None
    return tuple(row)


@pytest.mark.django_db
def test_runtime_role_cannot_bypass_rls() -> None:
    assert _scalar("SELECT rolbypassrls FROM pg_roles WHERE rolname = %s", [APP_ROLE]) is False
    assert _scalar("SELECT rolsuper FROM pg_roles WHERE rolname = %s", [APP_ROLE]) is False
    owned = _scalar("SELECT count(*) FROM pg_tables WHERE tableowner = %s", [APP_ROLE])
    assert owned == 0, "the app role must not own tables (owners can bypass non-forced RLS)"


@pytest.mark.django_db
def test_app_role_sees_only_its_own_shop(two_shops: tuple[Tenant, Tenant]) -> None:
    femina, other = two_shops
    with transaction.atomic(), connection.cursor() as cursor:
        cursor.execute(f"SET LOCAL ROLE {APP_ROLE}")
        activate_tenant(femina.id)

        # Even a raw query with no WHERE clause returns Femina's rows only.
        cursor.execute("SELECT DISTINCT tenant_id FROM tenancy_outlet")
        assert [r[0] for r in cursor.fetchall()] == [femina.id]

        # And asking for the other shop by id finds nothing.
        cursor.execute("SELECT count(*) FROM tenancy_outlet WHERE tenant_id = %s", [other.id])
        assert cursor.fetchone() == (0,)


@pytest.mark.django_db
def test_app_role_cannot_write_into_another_shop(two_shops: tuple[Tenant, Tenant]) -> None:
    femina, other = two_shops
    with (
        pytest.raises(DatabaseError, match="row-level security"),
        transaction.atomic(),
        connection.cursor() as cursor,
    ):
        cursor.execute(f"SET LOCAL ROLE {APP_ROLE}")
        activate_tenant(femina.id)
        cursor.execute(
            "INSERT INTO tenancy_outlet (id, tenant_id, name, address, is_default, created_at, "
            "updated_at) VALUES (gen_random_uuid(), %s, 'x', '', false, now(), now())",
            [other.id],
        )


@pytest.mark.django_db
def test_no_tenant_set_means_no_rows(two_shops: tuple[Tenant, Tenant]) -> None:
    with transaction.atomic(), connection.cursor() as cursor:
        cursor.execute(f"SET LOCAL ROLE {APP_ROLE}")
        cursor.execute("SELECT set_config('app.tenant_id', '', true)")  # an emptied setting
        cursor.execute("SELECT count(*) FROM tenancy_outlet")
        assert cursor.fetchone() == (0,)


def test_activate_tenant_refuses_to_run_outside_a_transaction() -> None:
    with pytest.raises(RuntimeError, match=r"inside transaction\.atomic"):
        activate_tenant(Tenant(slug="x", name="x").id)
