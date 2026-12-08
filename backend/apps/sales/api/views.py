"""Sales endpoints. Views only translate HTTP: rules live in services (plan §11)."""

from typing import Any
from uuid import UUID

from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permission_codes import (
    CUSTOMERS_MANAGE,
    RETURNS_CREATE,
    SALES_CANCEL,
    SALES_CREATE,
    SALES_CREDIT,
    SETTINGS_EDIT,
)
from apps.accounts.permissions import HasPerm, has_perm
from apps.core.pagination import BillCursorPagination
from apps.core.problems import ProblemError
from apps.core.schema import problems
from apps.parties.services import CustomerPushIn, push_customers
from apps.tenancy.models import Register, Tenant

from .. import selectors, services
from ..pricing import Discount
from ..services import ExchangeIn, LineIn, PaymentIn, ReturnLineIn, SaleIn, TotalsIn
from ..shop_settings import shop_settings
from .serializers import (
    LogoUploadSerializer,
    RegisterSerializer,
    SaleCancelSerializer,
    SaleDetailSerializer,
    SalePageSerializer,
    SaleReturnCreateSerializer,
    SalesQuerySerializer,
    SaleSummarySerializer,
    ShopBrandSerializer,
    ShopSerializer,
    ShopUpdateSerializer,
    SyncPullSerializer,
    SyncPushResponseSerializer,
    SyncPushSerializer,
    logo_url,
)

# Wire name → service name for PATCH /shop.
SHOP_WIRE_NAMES = {
    "name": "name",
    "legalName": "legal_name",
    "panVatNo": "pan_vat_no",
    "phone": "phone",
    "address": "address",
    "vatMode": "vat_mode",
    "vatRateBp": "vat_rate_bp",
    "billPrefix": "bill_prefix",
    "billFooter": "bill_footer",
    "purchaseVatInCost": "purchase_vat_in_cost",
    "creditOverdueDays": "credit_overdue_days",
}


def _tenant(request: Request) -> Tenant:
    tenant: Tenant = request.tenant  # type: ignore[attr-defined]  # set by TenantMiddleware
    return tenant


def _register(tenant: Tenant, register_id: Any) -> Register:
    """The counter a device says it is: active and in this shop, or the request is refused."""
    register: Register | None = (
        Register.objects.for_tenant(tenant)
        .select_related("outlet")
        .filter(pk=register_id, is_active=True)
        .first()
    )
    if register is None:
        raise ProblemError(
            status_code=400, code="unknown_register", title="This counter is not in the shop"
        )
    return register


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
        exchange=_exchange_in(raw["exchange"]),
        customer_id=raw["customerId"],
    )


def _return_lines(raw: list[dict[str, Any]]) -> list[ReturnLineIn]:
    return [ReturnLineIn(line["saleLineId"], line["qty"], line["damaged"]) for line in raw]


def _exchange_in(raw: dict[str, Any] | None) -> ExchangeIn | None:
    if raw is None:
        return None
    return ExchangeIn(raw["saleId"], _return_lines(raw["lines"]), raw["refundMethod"])


class SyncPushView(APIView):
    """The device's outbox: bills made at the counter, online or offline (plan §8.4)."""

    permission_classes = (HasPerm(SALES_CREATE),)

    @extend_schema(
        operation_id="syncPush",
        tags=["sync"],
        request=SyncPushSerializer,
        responses={200: SyncPushResponseSerializer, **problems(400, 403)},
        description=(
            "Bills in the order they were made, exchanges included. Each is answered on its own: "
            "saved, duplicate (already received; safe to forget) or refused with a code (keep it "
            "and show it)."
        ),
    )
    def post(self, request: Request) -> Response:
        data = SyncPushSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        tenant = _tenant(request)
        register = _register(tenant, data.validated_data["registerId"])
        customers = push_customers(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            customers=[CustomerPushIn(**raw) for raw in data.validated_data["customers"]],
            may_manage=has_perm(request, CUSTOMERS_MANAGE),
        )
        results = services.push_sales(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            register=register,
            sales=[_sale_in(raw) for raw in data.validated_data["sales"]],
            may_return=has_perm(request, RETURNS_CREATE),
            may_give_credit=has_perm(request, SALES_CREDIT),
        )
        return Response(
            SyncPushResponseSerializer({"customers": customers, "results": results}).data
        )


def _shop(tenant: Tenant) -> dict[str, Any]:
    """The shop as ShopSerializer reads it: Tenant columns plus the bill settings."""
    settings = shop_settings(tenant)
    return {
        "name": tenant.name,
        "legal_name": tenant.legal_name,
        "pan_vat_no": tenant.pan_vat_no,
        "phone": tenant.phone,
        "address": tenant.address,
        "vat_mode": settings.vat_mode,
        "vat_rate_bp": settings.vat_rate_bp,
        "bill_prefix": settings.bill_prefix,
        "bill_prefix_locked": selectors.bill_prefix_locked(tenant),
        "bill_footer": settings.bill_footer,
        "purchase_vat_in_cost": settings.purchase_vat_in_cost,
        "credit_overdue_days": settings.credit_overdue_days,
        "logo_url": logo_url(tenant.logo),
    }


def _shop_payload(tenant: Tenant) -> dict[str, Any]:
    return dict(ShopSerializer(_shop(tenant)).data)


def _sale_response(tenant: Tenant, sale_id: UUID) -> Response:
    sale = selectors.sale(tenant, sale_id)
    if sale is None:  # also for another shop's bill
        raise ProblemError(status_code=404, code="not_found", title="Not found")
    return Response(SaleDetailSerializer(sale, context={"shop": _shop(tenant)}).data)


class SalesView(APIView):
    """Bills already made, newest first. Whoever sells may look them up."""

    permission_classes = (HasPerm(SALES_CREATE),)

    @extend_schema(
        operation_id="salesList",
        tags=["sales"],
        parameters=[
            SalesQuerySerializer,
            OpenApiParameter("cursor", str, required=False),
            OpenApiParameter("limit", int, required=False),
        ],
        responses={200: SalePageSerializer, **problems(400, 403)},
    )
    def get(self, request: Request) -> Response:
        query = SalesQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        filters = query.validated_data
        qs = selectors.sales(
            _tenant(request),
            search=filters.get("search", ""),
            first_day=filters.get("firstDay"),
            last_day=filters.get("lastDay"),
            method=filters.get("method"),
            status=filters.get("status"),
        )
        paginator = BillCursorPagination()
        page = paginator.paginate_queryset(qs, request, view=self) or []
        return paginator.get_paginated_response(SaleSummarySerializer(page, many=True).data)


class SaleDetailView(APIView):
    permission_classes = (HasPerm(SALES_CREATE),)

    @extend_schema(
        operation_id="salesRetrieve",
        tags=["sales"],
        responses={200: SaleDetailSerializer, **problems(403, 404)},
    )
    def get(self, request: Request, sale_id: UUID) -> Response:
        return _sale_response(_tenant(request), sale_id)


class SaleCancelView(APIView):
    permission_classes = (HasPerm(SALES_CANCEL),)

    @extend_schema(
        operation_id="salesCancel",
        tags=["sales"],
        request=SaleCancelSerializer,
        responses={200: SaleDetailSerializer, **problems(400, 403, 404, 409)},
        description=(
            "The bill keeps its number and amounts; its stock and money go back today. Sending it "
            "again is safe: a bill is cancelled once."
        ),
    )
    def post(self, request: Request, sale_id: UUID) -> Response:
        data = SaleCancelSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        services.cancel_sale(
            tenant=_tenant(request),
            user=request.user,  # type: ignore[arg-type]
            sale_id=sale_id,
            reason=data.validated_data["reason"],
            refund_method=data.validated_data["refundMethod"],
        )
        return _sale_response(_tenant(request), sale_id)


class SaleReturnsView(APIView):
    permission_classes = (HasPerm(RETURNS_CREATE),)

    @extend_schema(
        operation_id="salesReturn",
        tags=["sales"],
        request=SaleReturnCreateSerializer,
        responses={200: SaleDetailSerializer, **problems(400, 403, 404, 409)},
        description=(
            "Take items back and give back what the customer paid for them. 409 return_too_many "
            "when more than was sold; 409 bill_cancelled."
        ),
    )
    def post(self, request: Request, sale_id: UUID) -> Response:
        data = SaleReturnCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        services.return_items(
            tenant=_tenant(request),
            user=request.user,  # type: ignore[arg-type]
            sale_id=sale_id,
            client_uuid=data.validated_data["clientUuid"],
            lines=_return_lines(data.validated_data["lines"]),
            refund_method=data.validated_data["refundMethod"],
        )
        return _sale_response(_tenant(request), sale_id)


class ShopView(APIView):
    """Settings → Shop: what the bill says about the shop, VAT, and bill numbers (1C.2)."""

    permission_classes = (HasPerm(SETTINGS_EDIT),)

    @extend_schema(
        operation_id="shopRetrieve",
        tags=["shop"],
        responses={200: ShopSerializer, **problems(403)},
    )
    def get(self, request: Request) -> Response:
        return Response(_shop_payload(_tenant(request)))

    @extend_schema(
        operation_id="shopUpdate",
        tags=["shop"],
        request=ShopUpdateSerializer,
        responses={200: ShopSerializer, **problems(400, 403, 409)},
        description=(
            "Send only what changed. 409 bill_prefix_locked once a bill exists; 400 pan_required "
            "when VAT is turned on without a PAN/VAT number."
        ),
    )
    def patch(self, request: Request) -> Response:
        data = ShopUpdateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        changes = {
            SHOP_WIRE_NAMES[key]: value.strip() if isinstance(value, str) else value
            for key, value in data.validated_data.items()
        }
        if "name" in changes and not changes["name"]:
            raise ProblemError(status_code=400, code="validation_error", title="Enter a name")
        shop = services.update_shop(
            tenant=_tenant(request),
            user=request.user,  # type: ignore[arg-type]
            changes=changes,
        )
        return Response(_shop_payload(shop))


class ShopLogoView(APIView):
    permission_classes = (HasPerm(SETTINGS_EDIT),)
    parser_classes = (MultiPartParser,)

    @extend_schema(
        operation_id="shopLogoCreate",
        tags=["shop"],
        request={"multipart/form-data": LogoUploadSerializer},
        responses={200: ShopSerializer, **problems(400, 403, 413)},
        description="A JPG, PNG or WebP up to 5 MB; kept as a 400 px WebP. Replaces the old logo.",
    )
    def post(self, request: Request) -> Response:
        data = LogoUploadSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        file = data.validated_data["file"]
        shop = services.set_shop_logo(
            tenant=_tenant(request),
            user=request.user,  # type: ignore[arg-type]
            upload=file,
            size=file.size,
        )
        return Response(_shop_payload(shop))

    @extend_schema(
        operation_id="shopLogoDestroy",
        tags=["shop"],
        responses={200: ShopSerializer, **problems(403)},
        description="Back to the shop's initials.",
    )
    def delete(self, request: Request) -> Response:
        shop = services.remove_shop_logo(
            tenant=_tenant(request),
            user=request.user,  # type: ignore[arg-type]
        )
        return Response(_shop_payload(shop))


class ShopBrandView(APIView):
    """Public on purpose: the login page shows the shop's name and logo before anyone signs in.
    Both are already on the shop's sign and its bills; nothing else is returned."""

    permission_classes = (AllowAny,)
    authentication_classes = ()

    @extend_schema(
        operation_id="shopBrand",
        tags=["shop"],
        responses={200: ShopBrandSerializer, **problems(404)},
    )
    def get(self, request: Request) -> Response:
        tenant = _tenant(request)
        return Response(
            ShopBrandSerializer({"name": tenant.name, "logoUrl": logo_url(tenant.logo)}).data
        )


class RegistersView(APIView):
    """The shop's counters, so a device can say which one it is (P4)."""

    permission_classes = (HasPerm(SALES_CREATE),)

    @extend_schema(
        operation_id="registersList",
        tags=["shop"],
        responses={200: RegisterSerializer(many=True), **problems(403)},
    )
    def get(self, request: Request) -> Response:
        registers = selectors.active_registers(_tenant(request))
        return Response(RegisterSerializer(registers, many=True).data)


class SyncPullView(APIView):
    """The device's copy of the catalog, stock and bill settings (plan §3, §8.4)."""

    permission_classes = (HasPerm(SALES_CREATE),)

    @extend_schema(
        operation_id="syncPull",
        tags=["sync"],
        parameters=[
            OpenApiParameter("register", str, required=True, description="This device's counter"),
            OpenApiParameter(
                "cursor", str, required=False, description="From the last pull; empty = everything"
            ),
        ],
        responses={200: SyncPullSerializer, **problems(400, 403)},
        description=(
            "Rows changed since the cursor, up to 500 of each kind per page. Pull again with the "
            "returned cursor while hasMore is true. Rows are only ever changed, never deleted: "
            "isActive=false means not on sale. The shop and this register's bill numbers come on "
            "every page."
        ),
    )
    def get(self, request: Request) -> Response:
        tenant = _tenant(request)
        try:
            register_id = UUID(request.query_params.get("register", ""))
        except ValueError:
            raise ProblemError(
                status_code=400, code="unknown_register", title="This counter is not in the shop"
            ) from None
        register = _register(tenant, register_id)
        page = selectors.sync_pull(
            tenant=tenant,
            register=register,
            cursor=selectors.PullCursor.decode(request.query_params.get("cursor")),
        )
        return Response(
            SyncPullSerializer(
                {
                    "cursor": page.cursor.encode(),
                    "has_more": page.has_more,
                    "shop": _shop(tenant),
                    "categories": page.categories,
                    "options": page.options,
                    "products": page.products,
                    "variants": page.variants,
                    "stock": page.stock,
                    "customers": page.customers,
                    "bill_sequences": page.bill_sequences,
                }
            ).data
        )
