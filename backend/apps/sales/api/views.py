"""Sales endpoints. Views only translate HTTP: rules live in services (plan §11)."""

from typing import Any

from drf_spectacular.utils import extend_schema
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permission_codes import SALES_CREATE, SETTINGS_EDIT
from apps.accounts.permissions import HasPerm
from apps.core.problems import ProblemError
from apps.core.schema import problems
from apps.tenancy.models import Register, Tenant

from .. import selectors, services
from ..pricing import Discount
from ..services import LineIn, PaymentIn, SaleIn, TotalsIn
from ..shop_settings import shop_settings
from .serializers import (
    LogoUploadSerializer,
    RegisterSerializer,
    ShopBrandSerializer,
    ShopSerializer,
    ShopUpdateSerializer,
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
}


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


def _shop_payload(tenant: Tenant) -> dict[str, Any]:
    settings = shop_settings(tenant)
    return dict(
        ShopSerializer(
            {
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
                "logo_url": logo_url(tenant.logo),
            }
        ).data
    )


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
