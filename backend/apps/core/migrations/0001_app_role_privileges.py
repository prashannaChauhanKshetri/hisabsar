"""Let the runtime role (hisabsar_app) use every table the owner creates, without owning them.


Runs before any table exists, so all later tables inherit the grants. In every database (dev, test,
production) the schema itself carries the rule, instead of a hand-run SQL script. The role is created
by infra/postgres/init (dev) or the server setup (Phase 0c).
"""

from django.db import migrations

APP_ROLE = "hisabsar_app"


class Migration(migrations.Migration):
    initial = True
    dependencies: list[tuple[str, str]] = []
    run_before = [
        ("contenttypes", "0001_initial"),
        ("accounts", "0001_initial"),
        ("tenancy", "0001_initial"),
        ("sessions", "0001_initial"),
    ]

    operations = [
        migrations.RunSQL(
            sql=[
                f"GRANT USAGE ON SCHEMA public TO {APP_ROLE}",
                "ALTER DEFAULT PRIVILEGES IN SCHEMA public "
                f"GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO {APP_ROLE}",
                "ALTER DEFAULT PRIVILEGES IN SCHEMA public "
                f"GRANT USAGE, SELECT ON SEQUENCES TO {APP_ROLE}",
            ],
            reverse_sql=[
                "ALTER DEFAULT PRIVILEGES IN SCHEMA public "
                f"REVOKE USAGE, SELECT ON SEQUENCES FROM {APP_ROLE}",
                "ALTER DEFAULT PRIVILEGES IN SCHEMA public "
                f"REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM {APP_ROLE}",
                f"REVOKE USAGE ON SCHEMA public FROM {APP_ROLE}",
            ],
        ),
    ]
