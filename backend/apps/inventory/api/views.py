from typing import Any

from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permission_codes import (
    CATALOG_VIEW,
    COST_PRICE_VIEW,
    STOCK_ADJUST,
    STOCK_COUNT,
)
from apps.accounts.permissions import HasPerm, PermsByMethod, has_perm
from apps.catalog.models import Variant
from apps.core.pagination import HisabsarCursorPagination, OffsetPagination
from apps.core.problems import ProblemError
from apps.core.schema import problems
from apps.tenancy.models import Tenant

from .. import selectors, services
from ..services import AdjustmentIn, CountedIn
from .serializers import (
    AdjustmentInSerializer,
    CountDetailSerializer,
    CountInSerializer,
    CountPageSerializer,
    CountPreviewInSerializer,
    CountPreviewSerializer,
    CountSummarySerializer,
    StockItemSerializer,
    StockPageSerializer,
    StockQuerySerializer,
    StockSummarySerializer,
)

NOT_FOUND = ProblemError(status_code=404, code="not_found", title="Not found")


def _tenant(request: Request) -> Tenant:
    tenant: Tenant = request.tenant  # type: ignore[attr-defined]  # set by TenantMiddleware
    return tenant


def _variants(tenant: Tenant, ids: list[Any]) -> dict[Any, Variant]:
    """The shop's active items among `ids`; refuses the request if any is not one of them."""
    found = {
        v.pk: v
        for v in Variant.objects.for_tenant(tenant).filter(
            pk__in=ids, is_active=True, product__is_active=True
        )
    }
    if len(found) != len(set(ids)):
        raise ProblemError(
            status_code=400, code="unknown_variant", title="An item is not in this shop"
        )
    return found


class StockView(APIView):
    """Every size and colour with what is on hand, by design (2B)."""

    permission_classes = (HasPerm(CATALOG_VIEW),)

    @extend_schema(
        operation_id="stockList",
        tags=["stock"],
        parameters=[
            StockQuerySerializer,
            OpenApiParameter("offset", int, required=False),
            OpenApiParameter("limit", int, required=False),
        ],
        responses={200: StockPageSerializer, **problems(400, 403)},
    )
    def get(self, request: Request) -> Response:
        query = StockQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        q = query.validated_data
        rows = selectors.stock(
            _tenant(request),
            search=q.get("search", "").strip(),
            category_id=q.get("categoryId"),
            show=q["show"],
        )
        paginator = OffsetPagination()
        page = paginator.paginate_queryset(rows, request, self) or []
        context = {"show_cost": has_perm(request, COST_PRICE_VIEW)}
        return paginator.get_paginated_response(
            StockItemSerializer(page, many=True, context=context).data
        )


class StockSummaryView(APIView):
    permission_classes = (HasPerm(CATALOG_VIEW),)

    @extend_schema(
        operation_id="stockSummary",
        tags=["stock"],
        responses={200: StockSummarySerializer, **problems(403)},
    )
    def get(self, request: Request) -> Response:
        found = selectors.summary(_tenant(request), show_cost=has_perm(request, COST_PRICE_VIEW))
        return Response(StockSummarySerializer(found).data)


class StockAdjustmentsView(APIView):
    permission_classes = (HasPerm(STOCK_ADJUST),)

    @extend_schema(
        operation_id="stockAdjust",
        tags=["stock"],
        request=AdjustmentInSerializer,
        responses={200: StockItemSerializer, **problems(400, 403)},
        description=(
            "Correct one item's stock with a reason: DAMAGED and LOST take out, FOUND puts back, "
            "OTHER goes either way and needs a note. Answers with the item as it is now."
        ),
    )
    def post(self, request: Request) -> Response:
        data = AdjustmentInSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        tenant = _tenant(request)
        variant = _variants(tenant, [v["variantId"]])[v["variantId"]]
        services.adjust_stock(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            data=AdjustmentIn(
                client_uuid=v["clientUuid"],
                variant=variant,
                qty_delta=v["qtyDelta"],
                reason=v["reason"],
                note=v["note"],
            ),
        )
        item = selectors.stock(tenant).get(pk=variant.pk)
        return Response(StockItemSerializer(item).data)


class StockCountsView(APIView):
    permission_classes = (HasPerm(STOCK_COUNT),)

    @extend_schema(
        operation_id="stockCountsList",
        tags=["stock"],
        parameters=[
            OpenApiParameter("cursor", str, required=False),
            OpenApiParameter("limit", int, required=False),
        ],
        responses={200: CountPageSerializer, **problems(403)},
    )
    def get(self, request: Request) -> Response:
        paginator = HisabsarCursorPagination()
        page = paginator.paginate_queryset(selectors.counts(_tenant(request)), request, self) or []
        return paginator.get_paginated_response(CountSummarySerializer(page, many=True).data)

    @extend_schema(
        operation_id="stockCountsPost",
        tags=["stock"],
        request=CountInSerializer,
        responses={200: CountDetailSerializer, **problems(400, 403)},
        description=(
            "Post a count: each item counted is compared with the books, and the differences are "
            "corrected. Items not in the count are left alone."
        ),
    )
    def post(self, request: Request) -> Response:
        data = CountInSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        tenant = _tenant(request)
        variants = _variants(tenant, [line["variantId"] for line in v["lines"]])
        posted = services.post_count(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            client_uuid=v["clientUuid"],
            note=v["note"],
            lines=[
                CountedIn(variants[line["variantId"]], line["countedQty"]) for line in v["lines"]
            ],
        )
        return Response(CountDetailSerializer(selectors.count(tenant, str(posted.pk))).data)


class StockCountPreviewView(APIView):
    """What the books say now for the items counted, to show the differences before posting."""

    permission_classes = (HasPerm(STOCK_COUNT),)

    @extend_schema(
        operation_id="stockCountsPreview",
        tags=["stock"],
        request=CountPreviewInSerializer,
        responses={200: CountPreviewSerializer, **problems(400, 403)},
    )
    def post(self, request: Request) -> Response:
        data = CountPreviewInSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        ids = data.validated_data["variantIds"]
        tenant = _tenant(request)
        _variants(tenant, ids)
        items = list(selectors.stock(tenant).filter(pk__in=ids))
        return Response(CountPreviewSerializer({"items": items}).data)


class StockCountDetailView(APIView):
    permission_classes = (PermsByMethod({"GET": STOCK_COUNT}),)

    @extend_schema(
        operation_id="stockCountsDetail",
        tags=["stock"],
        responses={200: CountDetailSerializer, **problems(403, 404)},
    )
    def get(self, request: Request, count_id: str) -> Response:
        found = selectors.count(_tenant(request), count_id)
        if found is None:
            raise NOT_FOUND
        return Response(CountDetailSerializer(found).data)
