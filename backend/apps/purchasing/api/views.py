from typing import Any
from uuid import UUID

from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permission_codes import COST_PRICE_VIEW, PURCHASES_CREATE, SUPPLIERS_PAY
from apps.accounts.permissions import HasPerm, PermsByMethod
from apps.catalog.models import Variant
from apps.core.pagination import (
    HisabsarCursorPagination,
    OffsetPagination,
    PurchaseCursorPagination,
)
from apps.core.problems import ProblemError
from apps.core.schema import problems
from apps.tenancy.models import Tenant

from .. import selectors, services
from ..models import Supplier
from ..services import PaymentIn, PurchaseIn, PurchaseLineIn
from .serializers import (
    LedgerEntrySerializer,
    LedgerPageSerializer,
    PurchaseDetailSerializer,
    PurchaseInSerializer,
    PurchasePageSerializer,
    PurchaseQuerySerializer,
    PurchaseSummarySerializer,
    ReasonInSerializer,
    SupplierInSerializer,
    SupplierPageSerializer,
    SupplierPaymentInSerializer,
    SupplierQuerySerializer,
    SupplierSerializer,
)

NOT_FOUND = ProblemError(status_code=404, code="not_found", title="Not found")
# Every purchase screen shows what things cost.
BUYING = (HasPerm(PURCHASES_CREATE), HasPerm(COST_PRICE_VIEW))


def _tenant(request: Request) -> Tenant:
    tenant: Tenant = request.tenant  # type: ignore[attr-defined]  # set by TenantMiddleware
    return tenant


def _supplier_or_404(tenant: Tenant, supplier_id: UUID) -> Supplier:
    found = selectors.supplier(tenant, supplier_id)
    if found is None:
        raise NOT_FOUND
    return found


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


class SuppliersView(APIView):
    permission_classes = BUYING

    @extend_schema(
        operation_id="suppliersList",
        tags=["purchasing"],
        parameters=[
            SupplierQuerySerializer,
            OpenApiParameter("offset", int, required=False),
            OpenApiParameter("limit", int, required=False),
        ],
        responses={200: SupplierPageSerializer, **problems(400, 403)},
    )
    def get(self, request: Request) -> Response:
        query = SupplierQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        q = query.validated_data
        rows = selectors.suppliers(
            _tenant(request), search=q.get("search", "").strip(), show=q["show"]
        )
        paginator = OffsetPagination()
        page = paginator.paginate_queryset(rows, request, self) or []
        return paginator.get_paginated_response(SupplierSerializer(page, many=True).data)

    @extend_schema(
        operation_id="suppliersCreate",
        tags=["purchasing"],
        request=SupplierInSerializer,
        responses={201: SupplierSerializer, **problems(400, 403, 409)},
    )
    def post(self, request: Request) -> Response:
        data = SupplierInSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        tenant = _tenant(request)
        fields = {k: v for k, v in data.validated_data.items() if k != "is_active"}
        made = services.create_supplier(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            fields=fields,
        )
        return Response(SupplierSerializer(_supplier_or_404(tenant, made.pk)).data, status=201)


class SupplierDetailView(APIView):
    permission_classes = BUYING

    @extend_schema(
        operation_id="suppliersDetail",
        tags=["purchasing"],
        responses={200: SupplierSerializer, **problems(403, 404)},
    )
    def get(self, request: Request, supplier_id: UUID) -> Response:
        return Response(SupplierSerializer(_supplier_or_404(_tenant(request), supplier_id)).data)

    @extend_schema(
        operation_id="suppliersUpdate",
        tags=["purchasing"],
        request=SupplierInSerializer(partial=True),
        responses={200: SupplierSerializer, **problems(400, 403, 404, 409)},
        description="Send only what changed. isActive false: no new purchases from it.",
    )
    def patch(self, request: Request, supplier_id: UUID) -> Response:
        tenant = _tenant(request)
        _supplier_or_404(tenant, supplier_id)
        data = SupplierInSerializer(data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        services.update_supplier(
            tenant=tenant, supplier_id=supplier_id, changes=dict(data.validated_data)
        )
        return Response(SupplierSerializer(_supplier_or_404(tenant, supplier_id)).data)


class SupplierLedgerView(APIView):
    permission_classes = BUYING

    @extend_schema(
        operation_id="suppliersLedger",
        tags=["purchasing"],
        parameters=[
            OpenApiParameter("cursor", str, required=False),
            OpenApiParameter("limit", int, required=False),
        ],
        responses={200: LedgerPageSerializer, **problems(403, 404)},
        description="The supplier's statement, newest first, with the balance after each line.",
    )
    def get(self, request: Request, supplier_id: UUID) -> Response:
        tenant = _tenant(request)
        _supplier_or_404(tenant, supplier_id)
        paginator = HisabsarCursorPagination()
        rows = selectors.ledger(tenant, supplier_id)
        page = paginator.paginate_queryset(rows, request, self) or []
        return paginator.get_paginated_response(LedgerEntrySerializer(page, many=True).data)


class SupplierPaymentsView(APIView):
    permission_classes = (HasPerm(SUPPLIERS_PAY),)

    @extend_schema(
        operation_id="suppliersPay",
        tags=["purchasing"],
        request=SupplierPaymentInSerializer,
        responses={200: SupplierSerializer, **problems(400, 403, 404, 409)},
        description=(
            "Pay what the shop owes, in part or in full (more_than_owed otherwise). Never from "
            "the counter's drawer. Answers with the supplier as it is now."
        ),
    )
    def post(self, request: Request, supplier_id: UUID) -> Response:
        tenant = _tenant(request)
        _supplier_or_404(tenant, supplier_id)
        data = SupplierPaymentInSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        services.pay_supplier(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            data=PaymentIn(
                client_uuid=v["clientUuid"],
                supplier_id=supplier_id,
                amount_npr=v["amountNpr"],
                method=v["method"],
                paid_on=v["paidOn"],
                note=v["note"],
            ),
        )
        return Response(SupplierSerializer(_supplier_or_404(tenant, supplier_id)).data)


class SupplierPaymentReverseView(APIView):
    permission_classes = (HasPerm(SUPPLIERS_PAY),)

    @extend_schema(
        operation_id="suppliersPaymentReverse",
        tags=["purchasing"],
        request=ReasonInSerializer,
        responses={200: SupplierSerializer, **problems(400, 403, 404)},
        description="A payment entered wrongly: kept, marked reversed, and owed again.",
    )
    def post(self, request: Request, supplier_id: UUID, payment_id: UUID) -> Response:
        tenant = _tenant(request)
        _supplier_or_404(tenant, supplier_id)
        data = ReasonInSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        payment = services.reverse_payment(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            payment_id=payment_id,
            reason=data.validated_data["reason"],
        )
        if payment is None or payment.supplier_id != supplier_id:
            raise NOT_FOUND
        return Response(SupplierSerializer(_supplier_or_404(tenant, supplier_id)).data)


class PurchasesView(APIView):
    permission_classes = BUYING

    @extend_schema(
        operation_id="purchasesList",
        tags=["purchasing"],
        parameters=[
            PurchaseQuerySerializer,
            OpenApiParameter("cursor", str, required=False),
            OpenApiParameter("limit", int, required=False),
        ],
        responses={200: PurchasePageSerializer, **problems(400, 403)},
    )
    def get(self, request: Request) -> Response:
        query = PurchaseQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        q = query.validated_data
        rows = selectors.purchases(
            _tenant(request),
            supplier_id=q.get("supplierId"),
            search=q.get("search", "").strip(),
            first_day=q.get("firstDay"),
            last_day=q.get("lastDay"),
        )
        paginator = PurchaseCursorPagination()
        page = paginator.paginate_queryset(rows, request, self) or []
        return paginator.get_paginated_response(PurchaseSummarySerializer(page, many=True).data)

    @extend_schema(
        operation_id="purchasesCreate",
        tags=["purchasing"],
        request=PurchaseInSerializer,
        responses={200: PurchaseDetailSerializer, **problems(400, 403, 404, 409)},
        description=(
            "Save a supplier's bill: stock goes up, each item's cost becomes this bill's, and "
            "what is not paid now is owed to the supplier. The server adds it up again. The same "
            "supplier bill number twice is refused (supplier_bill_exists)."
        ),
    )
    def post(self, request: Request) -> Response:
        data = PurchaseInSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        tenant = _tenant(request)
        _supplier_or_404(tenant, v["supplierId"])
        variants = _variants(tenant, [line["variantId"] for line in v["lines"]])
        saved = services.post_purchase(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            data=PurchaseIn(
                client_uuid=v["clientUuid"],
                supplier_id=v["supplierId"],
                ref_no=v["refNo"],
                billed_on=v["billedOn"],
                with_vat=v["withVat"],
                lines=[
                    PurchaseLineIn(variants[line["variantId"]], line["qty"], line["unitCostNpr"])
                    for line in v["lines"]
                ],
                paid_npr=v["paidNpr"],
                paid_by=v["paidBy"],
                note=v["note"],
            ),
        )
        return Response(PurchaseDetailSerializer(selectors.purchase(tenant, saved.pk)).data)


class PurchaseDetailView(APIView):
    permission_classes = (PermsByMethod({"GET": PURCHASES_CREATE}), HasPerm(COST_PRICE_VIEW))

    @extend_schema(
        operation_id="purchasesDetail",
        tags=["purchasing"],
        responses={200: PurchaseDetailSerializer, **problems(403, 404)},
    )
    def get(self, request: Request, purchase_id: UUID) -> Response:
        found = selectors.purchase(_tenant(request), purchase_id)
        if found is None:
            raise NOT_FOUND
        return Response(PurchaseDetailSerializer(found).data)


class PurchaseCancelView(APIView):
    permission_classes = BUYING

    @extend_schema(
        operation_id="purchasesCancel",
        tags=["purchasing"],
        request=ReasonInSerializer,
        responses={200: PurchaseDetailSerializer, **problems(400, 403, 404)},
        description=(
            "Cancel a purchase entered wrongly: its pieces go back out and its amount comes off "
            "the supplier's balance. It stays, marked cancelled; enter it again correctly."
        ),
    )
    def post(self, request: Request, purchase_id: UUID) -> Response:
        data = ReasonInSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        tenant = _tenant(request)
        cancelled = services.cancel_purchase(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            purchase_id=purchase_id,
            reason=data.validated_data["reason"],
        )
        if cancelled is None:
            raise NOT_FOUND
        return Response(PurchaseDetailSerializer(selectors.purchase(tenant, purchase_id)).data)
