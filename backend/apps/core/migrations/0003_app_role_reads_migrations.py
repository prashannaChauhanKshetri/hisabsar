"""Let the runtime role read django_migrations.

Django creates that table before the first migration runs, so 0001's default grants miss it. The app
only reads it (runserver and `migrate --check` look for unapplied migrations); writing stays with
the owner role, which runs migrations. Found on a freshly reset dev database.
"""

from django.db import migrations

APP_ROLE = "hisabsar_app"


class Migration(migrations.Migration):
    dependencies = [("core", "0002_extensions")]

    operations = [
        migrations.RunSQL(
            sql=f"GRANT SELECT ON django_migrations TO {APP_ROLE}",
            reverse_sql=f"REVOKE SELECT ON django_migrations FROM {APP_ROLE}",
        ),
    ]
