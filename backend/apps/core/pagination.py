"""Cursor pagination (plan §9): stable under inserts, ?cursor=&limit= (max 200)."""

from rest_framework.pagination import CursorPagination, LimitOffsetPagination


class HisabsarCursorPagination(CursorPagination):
    page_size = 50
    page_size_query_param = "limit"
    max_page_size = 200
    # UUIDv7 keys are time-ordered and unique, so "-id" is newest first and never ambiguous.
    ordering = "-id"


class BillCursorPagination(HisabsarCursorPagination):
    """By the time on the bill: one made offline days ago takes its place among that day's bills."""

    ordering = ("-billed_at", "-id")  # type: ignore[assignment]  # DRF accepts a tuple


class LedgerCursorPagination(HisabsarCursorPagination):
    """Newest event first; id breaks ties between movements recorded in the same instant."""

    ordering = ("-occurred_at", "-id")  # type: ignore[assignment]  # DRF accepts a tuple


class DayCursorPagination(HisabsarCursorPagination):
    """Earlier days at the counter, the last one closed first."""

    ordering = ("-closed_at", "-id")  # type: ignore[assignment]  # DRF accepts a tuple


class OffsetPagination(LimitOffsetPagination):
    """?offset=&limit= (max 200), for lists sorted by name, where a cursor cannot be used: a
    cursor needs one field that orders the rows, and "design, colour, size" is three."""

    default_limit = 50
    max_limit = 200


class PurchaseCursorPagination(HisabsarCursorPagination):
    """By the date on the supplier's bill: one entered late takes its place among that day's."""

    ordering = ("-billed_on", "-id")  # type: ignore[assignment]  # DRF accepts a tuple
