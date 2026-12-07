"""Locks that keep a counter's day whole (1E.2). Held until the transaction ends."""

from uuid import UUID

from django.db import connection

# Namespace for PostgreSQL advisory locks on a counter's cash drawer.
_DRAWER = 0x1E2


def hold_drawer(register_id: UUID, *, alone: bool = False) -> None:
    """Bills, cancels and returns hold it shared, so they never wait for each other. Closing the
    day holds it alone, so each of them is saved wholly before the close (and counted in that day)
    or wholly after it (and counted in the next)."""
    with connection.cursor() as cursor:
        if alone:
            cursor.execute(
                "SELECT pg_advisory_xact_lock(%s, hashtext(%s))", [_DRAWER, str(register_id)]
            )
        else:
            cursor.execute(
                "SELECT pg_advisory_xact_lock_shared(%s, hashtext(%s))", [_DRAWER, str(register_id)]
            )
