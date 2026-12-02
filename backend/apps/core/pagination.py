"""Cursor pagination (plan §9): stable under inserts, ?cursor=&limit= (max 200)."""

from rest_framework.pagination import CursorPagination


class HisabsarCursorPagination(CursorPagination):
    page_size = 50
    page_size_query_param = "limit"
    max_page_size = 200
    # UUIDv7 keys are time-ordered and unique, so "-id" is newest first and never ambiguous.
    ordering = "-id"


class LedgerCursorPagination(HisabsarCursorPagination):
    """Newest event first; id breaks ties between movements recorded in the same instant."""

    ordering = ("-occurred_at", "-id")  # type: ignore[assignment]  # DRF accepts a tuple
