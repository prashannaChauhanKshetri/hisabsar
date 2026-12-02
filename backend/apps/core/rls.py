"""Row-level security for tenant tables (plan §6): PostgreSQL itself refuses rows of other shops,
even if application code forgets a filter.

Add `EnableTenantRLS("<app>_<model>")` to the migration that creates each tenant table. A test lists
every TenantModel table and fails if one has no policy (apps/tenancy/tests/test_rls.py).
"""

from django.db import migrations

# NULLIF: once a transaction that ran SET LOCAL ends, current_setting(..., true) returns '' rather
# than NULL, and ''::uuid is an error. With NULLIF a missing tenant matches no rows instead.
CURRENT_TENANT = "NULLIF(current_setting('app.tenant_id', true), '')::uuid"


def EnableTenantRLS(table: str) -> migrations.RunSQL:  # named like a migration operation
    return migrations.RunSQL(
        sql=[
            f'ALTER TABLE "{table}" ENABLE ROW LEVEL SECURITY',
            # FORCE: the policy binds the table owner too (migrations, seeds), not only the app.
            f'ALTER TABLE "{table}" FORCE ROW LEVEL SECURITY',
            f'CREATE POLICY tenant_isolation ON "{table}" '
            f"USING (tenant_id = {CURRENT_TENANT}) WITH CHECK (tenant_id = {CURRENT_TENANT})",
        ],
        reverse_sql=[
            f'DROP POLICY IF EXISTS tenant_isolation ON "{table}"',
            f'ALTER TABLE "{table}" NO FORCE ROW LEVEL SECURITY',
            f'ALTER TABLE "{table}" DISABLE ROW LEVEL SECURITY',
        ],
    )
