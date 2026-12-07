from typing import Any

from drf_spectacular.utils import extend_schema
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permission_codes import SALES_CREATE
from apps.accounts.permissions import HasPerm
from apps.core.problems import ProblemError
from apps.core.schema import problems
from apps.tenancy.models import Register, Tenant

from .. import selectors, services
from ..services import CashStepIn
from .serializers import (
    CashDayQuerySerializer,
    CashDayResponseSerializer,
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
        day = None
        if session is not None:
            day = {
                "id": session.pk,
                "client_uuid": session.client_uuid,
                "status": session.status,
                "opened_at": session.opened_at,
                "created_by": session.created_by,
                "summary": selectors.day_summary(tenant, session),
                "movements": selectors.movements(tenant, session),
            }
        return Response(CashDayResponseSerializer({"day": day}).data)
