"""The current shop for row-level security: `app.tenant_id` in the current transaction."""

from collections.abc import Iterator
from contextlib import contextmanager
from uuid import UUID

from django.db import connection, transaction

from .models import Tenant


def activate_tenant(tenant_id: UUID) -> None:
    """Set the shop for the rest of the current transaction (SET LOCAL semantics).

    set_config(..., true) instead of `SET LOCAL app.tenant_id = '…'` because it takes a bound
    parameter: no SQL is ever built from a value.
    """
    if not connection.in_atomic_block:
        # Outside a transaction the setting would vanish immediately and RLS would hide every row.
        raise RuntimeError("activate_tenant() must run inside transaction.atomic()")
    with connection.cursor() as cursor:
        cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(tenant_id)])


@contextmanager
def tenant_context(tenant: Tenant) -> Iterator[None]:
    """For code outside a request (seeds, jobs, tests): `with tenant_context(t): ...`."""
    with transaction.atomic():
        activate_tenant(tenant.id)
        yield
