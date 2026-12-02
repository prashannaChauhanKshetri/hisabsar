"""PostgreSQL extensions the schema relies on (plan §4), installed by migration so every database
(dev, test, production) has them. Both are "trusted" extensions (PostgreSQL 13+): the database owner
can create them without superuser rights."""

from django.contrib.postgres.operations import CreateExtension
from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("core", "0001_app_role_privileges")]
    run_before = [("catalog", "0001_initial")]

    operations = [
        CreateExtension("citext"),  # case-insensitive text
        CreateExtension("pg_trgm"),  # trigram search (product names and codes)
    ]
