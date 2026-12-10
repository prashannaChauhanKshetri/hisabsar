"""Catalog endpoints. Views only translate HTTP: rules live in services and selectors (plan §11)."""

from dataclasses import asdict
from typing import Any

from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.parsers import MultiPartParser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permission_codes import (
    CATALOG_EDIT,
    CATALOG_VIEW,
    COST_PRICE_VIEW,
    PRICES_EDIT,
)
from apps.accounts.permissions import PermsByMethod, has_perm
from apps.core.pagination import HisabsarCursorPagination, LedgerCursorPagination
from apps.core.problems import ProblemError
from apps.core.schema import problems
from apps.tenancy.models import Tenant

from .. import selectors, services
from ..models import Category, Product
from ..online import CatalogSettings, catalog_settings
from ..services import ProductInput, VariantInput
from .serializers import (
    CatalogSettingsSerializer,
    CatalogSettingsUpdateSerializer,
    CategorySerializer,
    MovementPageSerializer,
    MovementSerializer,
    OptionSerializer,
    PhotoSerializer,
    PhotoUploadSerializer,
    PriceChangePageSerializer,
    PriceChangeSerializer,
    ProductCreateSerializer,
    ProductPageSerializer,
    ProductSerializer,
    ProductUpdateSerializer,
    VariantsAddSerializer,
    VariantSerializer,
    VariantUpdateSerializer,
)

VIEW_OR_EDIT = PermsByMethod({"GET": CATALOG_VIEW, "POST": CATALOG_EDIT, "PATCH": CATALOG_EDIT})
NOT_FOUND = ProblemError(status_code=404, code="not_found", title="Not found")


def _tenant(request: Request) -> Tenant:
    tenant: Tenant = request.tenant  # type: ignore[attr-defined]  # set by TenantMiddleware
    return tenant


def _context(request: Request) -> dict[str, Any]:
    return {"show_cost": has_perm(request, COST_PRICE_VIEW)}


def _flag(value: str | None) -> bool | None:
    """A yes/no filter: "true" or "false", anything else (or nothing) means no filter."""
    return {"true": True, "false": False}.get((value or "").lower())


def _category(request: Request, category_id: Any) -> Category | None:
    if category_id is None:
        return None
    found = selectors.categories(_tenant(request)).filter(pk=category_id).first()
    if found is None:
        raise ProblemError(status_code=400, code="validation_error", title="Unknown category")
    return found


def _variant_inputs(rows: list[dict[str, Any]]) -> list[VariantInput]:
    return [
        VariantInput(
            size=r["size"],
            colour=r["colour"],
            price_npr=r["priceNpr"],
            cost_npr=r["costNpr"],
            opening_qty=r["openingQty"],
        )
        for r in rows
    ]


class OptionsView(APIView):
    permission_classes = (VIEW_OR_EDIT,)

    @extend_schema(
        operation_id="optionsList",
        tags=["catalog"],
        parameters=[OpenApiParameter("kind", str, enum=["size", "colour"], required=False)],
        responses={200: OptionSerializer(many=True)},
    )
    def get(self, request: Request) -> Response:
        rows = selectors.options(_tenant(request), request.query_params.get("kind"))
        return Response(OptionSerializer(rows, many=True).data)

    @extend_schema(
        operation_id="optionsCreate",
        tags=["catalog"],
        request=OptionSerializer,
        responses={201: OptionSerializer, **problems(400, 409)},
    )
    def post(self, request: Request) -> Response:
        data = OptionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        option = services.create_option(
            tenant=_tenant(request),
            user=request.user,  # type: ignore[arg-type]
            kind=data.validated_data["kind"],
            value=data.validated_data["value"],
            hex_colour=data.validated_data.get("hex", ""),
        )
        return Response(OptionSerializer(option).data, status=status.HTTP_201_CREATED)


class CategoriesView(APIView):
    permission_classes = (VIEW_OR_EDIT,)

    @extend_schema(
        operation_id="categoriesList",
        tags=["catalog"],
        responses={200: CategorySerializer(many=True)},
    )
    def get(self, request: Request) -> Response:
        return Response(CategorySerializer(selectors.categories(_tenant(request)), many=True).data)

    @extend_schema(
        operation_id="categoriesCreate",
        tags=["catalog"],
        request=CategorySerializer,
        responses={201: CategorySerializer, **problems(400, 409)},
    )
    def post(self, request: Request) -> Response:
        data = CategorySerializer(data=request.data)
        data.is_valid(raise_exception=True)
        category = services.create_category(
            tenant=_tenant(request),
            user=request.user,  # type: ignore[arg-type]
            name=data.validated_data["name"],
            name_ne=data.validated_data.get("name_ne", ""),
        )
        return Response(CategorySerializer(category).data, status=status.HTTP_201_CREATED)


class ProductsView(APIView):
    permission_classes = (VIEW_OR_EDIT,)

    @extend_schema(
        operation_id="productsList",
        tags=["catalog"],
        parameters=[
            OpenApiParameter(
                "search", str, required=False, description="Name, code, fabric or barcode"
            ),
            OpenApiParameter("category", str, required=False),
            OpenApiParameter(
                "active",
                bool,
                required=False,
                description="false: only products switched off (not on sale). Default true.",
            ),
            OpenApiParameter(
                "online",
                bool,
                required=False,
                description="true: only products chosen for the online catalog; false: the others",
            ),
            OpenApiParameter("cursor", str, required=False),
            OpenApiParameter("limit", int, required=False),
        ],
        responses={200: ProductPageSerializer},
    )
    def get(self, request: Request) -> Response:
        qs = selectors.products(
            _tenant(request),
            search=request.query_params.get("search", "").strip(),
            category_id=request.query_params.get("category") or None,
            active=request.query_params.get("active", "true").lower() != "false",
            online=_flag(request.query_params.get("online")),
        )
        paginator = HisabsarCursorPagination()
        page = paginator.paginate_queryset(qs, request, view=self) or []
        return paginator.get_paginated_response(
            ProductSerializer(page, many=True, context=_context(request)).data
        )

    @extend_schema(
        operation_id="productsCreate",
        tags=["catalog"],
        request=ProductCreateSerializer,
        responses={201: ProductSerializer, **problems(400, 409)},
    )
    def post(self, request: Request) -> Response:
        data = ProductCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        tenant = _tenant(request)
        product = services.create_product(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            data=ProductInput(
                name=v["name"],
                code=v["code"],
                name_ne=v["nameNe"],
                category=_category(request, v["categoryId"]),
                description=v["description"],
                fabric=v["fabric"],
                show_online=v["showOnline"],
                variants=_variant_inputs(v["variants"]),
            ),
        )
        created = selectors.product(tenant, str(product.pk))
        return Response(
            ProductSerializer(created, context=_context(request)).data,
            status=status.HTTP_201_CREATED,
        )


class ProductDetailView(APIView):
    permission_classes = (VIEW_OR_EDIT,)

    def _get(self, request: Request, product_id: str) -> Product:
        found = selectors.product(_tenant(request), product_id)
        if found is None:
            raise NOT_FOUND  # also for another shop's product: RLS hides it
        return found

    @extend_schema(
        operation_id="productsRetrieve",
        tags=["catalog"],
        responses={200: ProductSerializer, **problems(404)},
    )
    def get(self, request: Request, product_id: str) -> Response:
        return Response(
            ProductSerializer(self._get(request, product_id), context=_context(request)).data
        )

    @extend_schema(
        operation_id="productsUpdate",
        tags=["catalog"],
        request=ProductUpdateSerializer,
        responses={200: ProductSerializer, **problems(400, 404)},
    )
    def patch(self, request: Request, product_id: str) -> Response:
        product = self._get(request, product_id)
        data = ProductUpdateSerializer(data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        names = {
            "name": "name",
            "nameNe": "name_ne",
            "description": "description",
            "fabric": "fabric",
            "isActive": "is_active",
            "showOnline": "show_online",
            "tiktokUrl": "tiktok_url",
        }
        changes = {names[k]: v for k, v in data.validated_data.items() if k in names}
        if "categoryId" in data.validated_data:
            changes["category"] = _category(request, data.validated_data["categoryId"])
        services.update_product(tenant=_tenant(request), product=product, changes=changes)
        return Response(
            ProductSerializer(self._get(request, product_id), context=_context(request)).data
        )


class ProductVariantsView(APIView):
    permission_classes = (PermsByMethod({"POST": CATALOG_EDIT}),)

    @extend_schema(
        operation_id="productsAddVariants",
        tags=["catalog"],
        request=VariantsAddSerializer,
        responses={201: ProductSerializer, **problems(400, 404, 409)},
    )
    def post(self, request: Request, product_id: str) -> Response:
        tenant = _tenant(request)
        product = selectors.product(tenant, product_id)
        if product is None:
            raise NOT_FOUND
        data = VariantsAddSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        services.add_variants(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            product=product,
            variants=_variant_inputs(data.validated_data["variants"]),
        )
        refreshed = selectors.product(tenant, product_id)
        return Response(
            ProductSerializer(refreshed, context=_context(request)).data,
            status=status.HTTP_201_CREATED,
        )


class VariantDetailView(APIView):
    permission_classes = (PermsByMethod({"PATCH": CATALOG_EDIT}),)

    @extend_schema(
        operation_id="variantsUpdate",
        tags=["catalog"],
        request=VariantUpdateSerializer,
        responses={200: VariantSerializer, **problems(400, 403, 404)},
    )
    def patch(self, request: Request, variant_id: str) -> Response:
        tenant = _tenant(request)
        variant = selectors.variant_with_stock(tenant, variant_id)
        if variant is None:
            raise NOT_FOUND
        data = VariantUpdateSerializer(data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        # Money fields need their own permission on top of catalog.edit (plan §10.1).
        if ("priceNpr" in v and not has_perm(request, PRICES_EDIT)) or (
            "costNpr" in v and not has_perm(request, COST_PRICE_VIEW)
        ):
            raise ProblemError(status_code=403, code="permission_denied", title="Not allowed")
        services.update_variant(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            variant=variant,
            price_npr=v.get("priceNpr"),
            price_reason=v.get("priceReason", ""),
            cost_npr=v.get("costNpr"),
            low_stock_level=v.get("lowStockLevel"),
            is_active=v.get("isActive"),
        )
        updated = selectors.variant_with_stock(tenant, variant_id)
        return Response(VariantSerializer(updated, context=_context(request)).data)


class VariantMovementsView(APIView):
    permission_classes = (PermsByMethod({"GET": CATALOG_VIEW}),)

    @extend_schema(
        operation_id="variantsMovements",
        tags=["catalog"],
        parameters=[
            OpenApiParameter("cursor", str, required=False),
            OpenApiParameter("limit", int, required=False),
        ],
        responses={200: MovementPageSerializer, **problems(404)},
    )
    def get(self, request: Request, variant_id: str) -> Response:
        tenant = _tenant(request)
        if selectors.variant_with_stock(tenant, variant_id) is None:
            raise NOT_FOUND
        paginator = LedgerCursorPagination()
        page = (
            paginator.paginate_queryset(selectors.movements(tenant, variant_id), request, self)
            or []
        )
        return paginator.get_paginated_response(MovementSerializer(page, many=True).data)


class VariantPriceChangesView(APIView):
    permission_classes = (PermsByMethod({"GET": CATALOG_VIEW}),)

    @extend_schema(
        operation_id="variantsPriceChanges",
        tags=["catalog"],
        parameters=[
            OpenApiParameter("cursor", str, required=False),
            OpenApiParameter("limit", int, required=False),
        ],
        responses={200: PriceChangePageSerializer, **problems(404)},
    )
    def get(self, request: Request, variant_id: str) -> Response:
        tenant = _tenant(request)
        if selectors.variant_with_stock(tenant, variant_id) is None:
            raise NOT_FOUND
        paginator = HisabsarCursorPagination()  # UUIDv7 ids: "-id" is newest first
        page = (
            paginator.paginate_queryset(selectors.price_changes(tenant, variant_id), request, self)
            or []
        )
        return paginator.get_paginated_response(PriceChangeSerializer(page, many=True).data)


class ProductPhotosView(APIView):
    permission_classes = (PermsByMethod({"POST": CATALOG_EDIT}),)
    parser_classes = (MultiPartParser,)

    @extend_schema(
        operation_id="productsPhotosCreate",
        tags=["catalog"],
        request={"multipart/form-data": PhotoUploadSerializer},
        responses={201: PhotoSerializer, **problems(400, 404, 409, 413)},
    )
    def post(self, request: Request, product_id: str) -> Response:
        tenant = _tenant(request)
        product = selectors.product(tenant, product_id)
        if product is None:
            raise NOT_FOUND
        data = PhotoUploadSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        upload = data.validated_data["file"]
        photo = services.add_photo(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            product=product,
            upload=upload,
            size=upload.size,
            colour=data.validated_data["colour"],
        )
        return Response(PhotoSerializer(photo).data, status=status.HTTP_201_CREATED)


class PhotoDetailView(APIView):
    permission_classes = (PermsByMethod({"DELETE": CATALOG_EDIT}),)

    @extend_schema(
        operation_id="photosDelete",
        tags=["catalog"],
        responses={204: None, **problems(404)},
    )
    def delete(self, request: Request, photo_id: str) -> Response:
        tenant = _tenant(request)
        photo = selectors.photo(tenant, photo_id)
        if photo is None:
            raise NOT_FOUND
        services.delete_photo(tenant=tenant, photo=photo)
        return Response(status=status.HTTP_204_NO_CONTENT)


class CatalogSettingsView(APIView):
    """The online catalog's settings (Phase 4): on or off, prices, WhatsApp, TikTok."""

    permission_classes = (PermsByMethod({"GET": CATALOG_VIEW, "PATCH": CATALOG_EDIT}),)

    def _body(self, tenant: Tenant, found: CatalogSettings) -> dict[str, Any]:
        return CatalogSettingsSerializer(
            {**asdict(found), "shownCount": selectors.online_count(tenant)}
        ).data

    @extend_schema(
        operation_id="catalogSettingsRetrieve",
        tags=["catalog"],
        responses={200: CatalogSettingsSerializer},
    )
    def get(self, request: Request) -> Response:
        tenant = _tenant(request)
        return Response(self._body(tenant, catalog_settings(tenant)))

    @extend_schema(
        operation_id="catalogSettingsUpdate",
        tags=["catalog"],
        request=CatalogSettingsUpdateSerializer,
        responses={200: CatalogSettingsSerializer, **problems(400)},
    )
    def patch(self, request: Request) -> Response:
        data = CatalogSettingsUpdateSerializer(data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        tenant = _tenant(request)
        saved = services.update_catalog_settings(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            changes=dict(data.validated_data),
        )
        return Response(self._body(tenant, saved))
