from typing import Any
from uuid import UUID

from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permission_codes import CASH_CLOSE_SESSION, SALES_CREATE
from apps.accounts.permissions import HasPerm
from apps.core.pagination import DayCursorPagination
from apps.core.problems import ProblemError
from apps.core.schema import problems
from apps.tenancy.models import Register, Tenant

from .. import selectors, services
from ..models import CashSession
from ..services import CashStepIn, CloseIn
from .serializers import (
    CashCloseSerializer,
    CashDayPageSerializer,
    CashDayQuerySerializer,
    CashDayResponseSerializer,
    CashDayRowSerializer,
    CashDaySerializer,
    CashDaysQuerySerializer,
    CashPushResponseSerializer,
    CashPushSerializer,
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
