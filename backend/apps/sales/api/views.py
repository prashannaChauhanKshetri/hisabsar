"""Sales endpoints. Views only translate HTTP: rules live in services (plan §11)."""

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

from .. import services
from ..pricing import Discount
from ..services import LineIn, PaymentIn, SaleIn, TotalsIn
from .serializers import SyncPushResponseSerializer, SyncPushSerializer


def _tenant(request: Request) -> Tenant:
    tenant: Tenant = request.tenant  # type: ignore[attr-defined]  # set by TenantMiddleware
    return tenant


def _discount(raw: dict[str, Any] | None) -> Discount | None:
    return Discount(raw["type"], raw["value"]) if raw else None


def _sale_in(raw: dict[str, Any]) -> SaleIn:
    totals = raw["totals"]
    return SaleIn(
        client_uuid=raw["clientUuid"],
        bill_no=raw["billNo"],
        seq=raw["seq"],
        billed_at=raw["billedAt"],
        vat_mode=raw["vatMode"],
        vat_rate_bp=raw["vatRateBp"],
        bill_discount=_discount(raw["billDiscount"]),
        lines=[
            LineIn(
                variant_id=line["variantId"],
                qty=line["qty"],
                unit_price_npr=line["unitPriceNpr"],
                discount=_discount(line["discount"]),
            )
            for line in raw["lines"]
        ],
        payments=[
            PaymentIn(p["method"], p["amountNpr"], p["tenderedNpr"]) for p in raw["payments"]
        ],
        totals=TotalsIn(
            totals["subtotalNpr"], totals["discountNpr"], totals["vatNpr"], totals["totalNpr"]
        ),
    )


class SyncPushView(APIView):
    """The device's outbox: bills made at the counter, online or offline (plan §8.4)."""

    permission_classes = (HasPerm(SALES_CREATE),)

    @extend_schema(
        operation_id="syncPush",
        tags=["sync"],
        request=SyncPushSerializer,
        responses={200: SyncPushResponseSerializer, **problems(400, 403)},
        description=(
            "Bills in the order they were made. Each is answered on its own: saved, duplicate "
            "(already received; safe to forget) or refused with a code (keep it and show it)."
        ),
    )
    def post(self, request: Request) -> Response:
        data = SyncPushSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        tenant = _tenant(request)
        register = (
            Register.objects.for_tenant(tenant)
            .select_related("outlet")
            .filter(pk=data.validated_data["registerId"], is_active=True)
            .first()
        )
        if register is None:
            raise ProblemError(
                status_code=400, code="unknown_register", title="This counter is not in the shop"
            )
        results = services.push_sales(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            register=register,
            sales=[_sale_in(raw) for raw in data.validated_data["sales"]],
        )
        return Response(SyncPushResponseSerializer({"results": results}).data)
