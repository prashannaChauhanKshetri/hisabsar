from typing import Any
from uuid import UUID

from django.http import HttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permission_codes import CASH_CLOSE_SESSION, SALES_CREATE
from apps.accounts.permissions import HasPerm
from apps.core.pagination import DayCursorPagination
from apps.core.problems import ProblemError
from apps.core.schema import problems
from apps.reports.api.serializers import DashboardQuerySerializer
from apps.tenancy.models import Register, Tenant

from .. import exports, selectors, services
from ..models import CashSession
from ..services import CashStepIn, CloseIn, ExpenseIn
from .serializers import (
    BookDaySerializer,
    BookExportQuerySerializer,
    CashBookSerializer,
    CashCloseSerializer,
    CashDayPageSerializer,
    CashDayQuerySerializer,
    CashDayResponseSerializer,
    CashDayRowSerializer,
    CashDaySerializer,
    CashDaysQuerySerializer,
    CashPushResponseSerializer,
    CashPushSerializer,
    ExpenseInSerializer,
    ExpenseReverseSerializer,
    ExpenseRowSerializer,
    ExpensesSerializer,
)


def _tenant(request: Request) -> Tenant:
    tenant: Tenant = request.tenant  # type: ignore[attr-defined]  # set by TenantMiddleware
    return tenant


def _register(tenant: Tenant, register_id: Any) -> Register:
    register: Register | None = (
        Register.objects.for_tenant(tenant).filter(pk=register_id, is_active=True).first()
    )
    if register is None:
        raise ProblemError(
            status_code=400, code="unknown_register", title="This counter is not in the shop"
        )
    return register


class CashPushView(APIView):
    """The device's cash outbox (C2): opening the day, cash in, cash out and expenses."""

    permission_classes = (HasPerm(SALES_CREATE),)

    @extend_schema(
        operation_id="cashPush",
        tags=["cash"],
        request=CashPushSerializer,
        responses={200: CashPushResponseSerializer, **problems(400, 403)},
        description=(
            "Cash steps in the order they were taken. Each is answered on its own: saved, "
            "duplicate (already received; safe to forget) or refused with a code."
        ),
    )
    def post(self, request: Request) -> Response:
        data = CashPushSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        tenant = _tenant(request)
        results = services.push_cash(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            register=_register(tenant, data.validated_data["registerId"]),
            steps=[
                CashStepIn(
                    client_uuid=raw["clientUuid"],
                    kind=raw["kind"],
                    day_uuid=raw["dayUuid"],
                    amount_npr=raw["amountNpr"],
                    note=raw["note"].strip(),
                    at=raw["at"],
                    what_for=raw["whatFor"],
                )
                for raw in data.validated_data["steps"]
            ],
        )
        return Response(CashPushResponseSerializer({"results": results}).data)


class CashDayView(APIView):
    """The counter's open day: what the drawer should hold, and every cash movement."""

    permission_classes = (HasPerm(SALES_CREATE),)

    @extend_schema(
        operation_id="cashDay",
        tags=["cash"],
        parameters=[CashDayQuerySerializer],
        responses={200: CashDayResponseSerializer, **problems(400, 403)},
    )
    def get(self, request: Request) -> Response:
        query = CashDayQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        tenant = _tenant(request)
        session = selectors.open_day(tenant, _register(tenant, query.validated_data["registerId"]))
        day = _day(tenant, session) if session is not None else None
        return Response(CashDayResponseSerializer({"day": day}).data)


def _day(tenant: Tenant, session: CashSession) -> dict[str, Any]:
    """A day with its figures, as CashDaySerializer shows it."""
    closed = session.status == CashSession.Status.CLOSED
    return {
        "id": session.pk,
        "client_uuid": session.client_uuid,
        "register": session.register,
        "status": session.status,
        "opened_at": session.opened_at,
        "created_by": session.created_by,
        "summary": selectors.day_summary(tenant, session),
        "movements": selectors.movements(tenant, session),
        "closing": session if closed else None,
    }


def _found(session: CashSession | None) -> CashSession:
    if session is None:
        raise ProblemError(status_code=404, code="not_found", title="This day is not in the shop")
    return session


class CashDaysView(APIView):
    """Earlier days, the last one closed first."""

    permission_classes = (HasPerm(SALES_CREATE),)

    @extend_schema(
        operation_id="cashDays",
        tags=["cash"],
        parameters=[
            CashDaysQuerySerializer,
            OpenApiParameter("cursor", str, required=False),
            OpenApiParameter("limit", int, required=False),
        ],
        responses={200: CashDayPageSerializer, **problems(400, 403)},
    )
    def get(self, request: Request) -> Response:
        query = CashDaysQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        tenant = _tenant(request)
        register_id = query.validated_data.get("registerId")
        register = _register(tenant, register_id) if register_id else None
        paginator = DayCursorPagination()
        page = paginator.paginate_queryset(
            selectors.closed_days(tenant, register), request, view=self
        )
        return paginator.get_paginated_response(CashDayRowSerializer(page or [], many=True).data)


class CashDayDetailView(APIView):
    """One day, open or closed, with its figures and its count; printed as the day summary."""

    permission_classes = (HasPerm(SALES_CREATE),)

    @extend_schema(
        operation_id="cashDayRetrieve",
        tags=["cash"],
        responses={200: CashDaySerializer, **problems(403, 404)},
    )
    def get(self, request: Request, day_id: UUID) -> Response:
        tenant = _tenant(request)
        session = _found(selectors.day(tenant, day_id))
        return Response(CashDaySerializer(_day(tenant, session)).data)


class CashCloseView(APIView):
    """Count the drawer and close the day (1E.2). Needs the internet, to count every bill (C2)."""

    permission_classes = (HasPerm(CASH_CLOSE_SESSION),)

    @extend_schema(
        operation_id="cashClose",
        tags=["cash"],
        request=CashCloseSerializer,
        responses={200: CashDaySerializer, **problems(400, 403, 404, 409)},
        description=(
            "Any difference needs a reason (reason_required). If bills or refunds arrived since "
            "the figures were shown, it is refused with day_changed. Sending it again is safe: "
            "a day is closed once."
        ),
    )
    def post(self, request: Request, day_id: UUID) -> Response:
        data = CashCloseSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        body = data.validated_data
        tenant = _tenant(request)
        _found(
            services.close_day(
                tenant=tenant,
                user=request.user,  # type: ignore[arg-type]
                day_id=day_id,
                close=CloseIn(
                    notes={n["note_npr"]: n["count"] for n in body["notes"]},
                    coins_npr=body["coinsNpr"],
                    qr_merchant_npr=body["qrMerchantNpr"],
                    expected_cash_npr=body["expectedCashNpr"],
                    qr_npr=body["qrNpr"],
                    cash_reason=body["cashReason"].strip(),
                    qr_reason=body["qrReason"].strip(),
                ),
            )
        )
        session = _found(selectors.day(tenant, day_id))
        return Response(CashDaySerializer(_day(tenant, session)).data)


# --- The cash book and expenses (2F): for those who close days ---

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
FILE_RESPONSES = {(200, XLSX): OpenApiResponse(response=OpenApiTypes.BINARY), **problems(400, 403)}


def _days(request: Request, serializer: type[DashboardQuerySerializer]) -> dict[str, Any]:
    query = serializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    return dict(query.validated_data)


def _file(request: Request, report: str) -> exports.CashExport:
    q = _days(request, BookExportQuerySerializer)
    return exports.CashExport(
        report=report,
        tenant=_tenant(request),
        first_day=q["firstDay"],
        last_day=q["lastDay"],
        by="day",
        calendar=q["calendar"],
        language=q["language"],
    )


def _excel(export: exports.CashExport, content: bytes) -> HttpResponse:
    response = HttpResponse(content, content_type=XLSX)
    response["Content-Disposition"] = f'attachment; filename="{export.filename}"'
    return response


class CashBookView(APIView):
    """Every counter-day opened in the period: cash in and out of the drawer, counted, left at
    close. And, apart, what was paid to suppliers (never from the drawer)."""

    permission_classes = (HasPerm(CASH_CLOSE_SESSION),)

    @extend_schema(
        operation_id="cashBook",
        tags=["cash"],
        parameters=[DashboardQuerySerializer],
        responses={200: CashBookSerializer, **problems(400, 403)},
    )
    def get(self, request: Request) -> Response:
        q = _days(request, DashboardQuerySerializer)
        found = selectors.cash_book(_tenant(request), q["firstDay"], q["lastDay"])
        return Response(CashBookSerializer(found).data)


class CashBookExportView(APIView):
    permission_classes = (HasPerm(CASH_CLOSE_SESSION),)

    @extend_schema(
        operation_id="cashBookExport",
        tags=["cash"],
        parameters=[BookExportQuerySerializer],
        responses=FILE_RESPONSES,
    )
    def get(self, request: Request) -> HttpResponse:
        e = _file(request, "cash-book")
        found = selectors.cash_book(e.tenant, e.first_day, e.last_day)
        return _excel(e, exports.cash_book(e, found))


class CashBookDayView(APIView):
    """One counter-day's cash steps in time order, with what the drawer should hold after each."""

    permission_classes = (HasPerm(CASH_CLOSE_SESSION),)

    @extend_schema(
        operation_id="cashBookDay",
        tags=["cash"],
        responses={200: BookDaySerializer, **problems(403, 404)},
    )
    def get(self, request: Request, day_id: UUID) -> Response:
        tenant = _tenant(request)
        session = _found(selectors.day(tenant, day_id))
        return Response(BookDaySerializer(selectors.book_day(tenant, session)).data)


class ExpensesView(APIView):
    """Expenses paid in the period, from a drawer or outside it; add one paid outside it."""

    permission_classes = (HasPerm(CASH_CLOSE_SESSION),)

    @extend_schema(
        operation_id="expensesList",
        tags=["cash"],
        parameters=[DashboardQuerySerializer],
        responses={200: ExpensesSerializer, **problems(400, 403)},
    )
    def get(self, request: Request) -> Response:
        q = _days(request, DashboardQuerySerializer)
        found = selectors.expenses(_tenant(request), q["firstDay"], q["lastDay"])
        return Response(ExpensesSerializer(found).data)

    @extend_schema(
        operation_id="expensesAdd",
        tags=["cash"],
        request=ExpenseInSerializer,
        responses={200: ExpenseRowSerializer, **problems(400, 403)},
        description=(
            "An expense paid outside the drawer (bank, QR, the owner's pocket): it never changes "
            "Day close. One paid from the drawer is a cash step (cash/push). Sending the same "
            "clientUuid again is safe."
        ),
    )
    def post(self, request: Request) -> Response:
        data = ExpenseInSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        expense = services.add_expense(
            tenant=_tenant(request),
            user=request.user,  # type: ignore[arg-type]
            data=ExpenseIn(
                client_uuid=v["clientUuid"],
                spent_on=v["spentOn"],
                amount_npr=v["amountNpr"],
                paid_from=v["paidFrom"],
                what_for=v["whatFor"],
                note=v["note"],
            ),
        )
        return Response(ExpenseRowSerializer(selectors.expense_row(expense)).data)


class ExpenseReverseView(APIView):
    permission_classes = (HasPerm(CASH_CLOSE_SESSION),)

    @extend_schema(
        operation_id="expensesReverse",
        tags=["cash"],
        request=ExpenseReverseSerializer,
        responses={200: ExpenseRowSerializer, **problems(400, 403, 404)},
        description="An expense entered wrongly: kept, marked reversed, and no longer counted.",
    )
    def post(self, request: Request, expense_id: UUID) -> Response:
        data = ExpenseReverseSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        expense = services.reverse_expense(
            tenant=_tenant(request),
            user=request.user,  # type: ignore[arg-type]
            expense_id=expense_id,
            reason=data.validated_data["reason"],
        )
        if expense is None:
            raise ProblemError(
                status_code=404, code="not_found", title="This expense is not in the shop"
            )
        return Response(ExpenseRowSerializer(selectors.expense_row(expense)).data)


class ExpensesExportView(APIView):
    permission_classes = (HasPerm(CASH_CLOSE_SESSION),)

    @extend_schema(
        operation_id="expensesExport",
        tags=["cash"],
        parameters=[BookExportQuerySerializer],
        responses=FILE_RESPONSES,
    )
    def get(self, request: Request) -> HttpResponse:
        e = _file(request, "expenses")
        found = selectors.expenses(e.tenant, e.first_day, e.last_day)
        return _excel(e, exports.expenses(e, found))
