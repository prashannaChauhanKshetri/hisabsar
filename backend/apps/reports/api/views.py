from collections.abc import Callable
from typing import Any, TypeVar

from django.http import HttpResponse
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permission_codes import COST_PRICE_VIEW, LEDGERS_VIEW, REPORTS_VIEW
from apps.accounts.permissions import HasPerm, has_perm
from apps.core.bsdate import NEPAL
from apps.core.schema import problems
from apps.tenancy.models import Tenant

from .. import exports, selectors
from ..selectors import purchases, stock, tables
from .serializers import (
    DashboardQuerySerializer,
    DashboardSerializer,
    ExportQuerySerializer,
    ItemsExportQuerySerializer,
    ItemsQuerySerializer,
    ItemsSerializer,
    PaymentMethodsSerializer,
    PeriodQuerySerializer,
    PurchasesExportQuerySerializer,
    PurchasesSerializer,
    SalesSummarySerializer,
    SlowMoversExportQuerySerializer,
    SlowMoversQuerySerializer,
    SlowMoversSerializer,
    StockValueExportQuerySerializer,
    StockValueQuerySerializer,
    StockValueSerializer,
)


class DashboardView(APIView):
    """The owner's Home: sales, cash and QR, what sells (designs, categories, sizes, colours,
    hours), what does not (slow movers, low stock), the latest bills, profit for those who may see
    costs, and what customers owe for those who may see their statements."""

    permission_classes = (HasPerm(REPORTS_VIEW),)

    @extend_schema(
        operation_id="reportsDashboard",
        tags=["reports"],
        parameters=[DashboardQuerySerializer],
        responses={200: DashboardSerializer, **problems(400, 403)},
    )
    def get(self, request: Request) -> Response:
        query = DashboardQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        tenant: Tenant = request.tenant  # type: ignore[attr-defined]  # set by TenantMiddleware
        found = selectors.dashboard(
            tenant,
            query.validated_data["firstDay"],
            query.validated_data["lastDay"],
            show_cost=has_perm(request, COST_PRICE_VIEW),
            show_credit=has_perm(request, LEDGERS_VIEW),
        )
        return Response(DashboardSerializer(found).data)


View = TypeVar("View", bound=Callable[..., Any])

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _period(request: Request, serializer: type[DashboardQuerySerializer]) -> dict[str, Any]:
    query = serializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    return dict(query.validated_data)


def _excel(export: exports.Export, content: bytes) -> HttpResponse:
    response = HttpResponse(content, content_type=XLSX)
    response["Content-Disposition"] = f'attachment; filename="{export.filename}"'
    return response


def _export(request: Request, report: str) -> exports.Export:
    q = _period(request, ExportQuerySerializer)
    return exports.Export(
        report=report,
        tenant=request.tenant,  # type: ignore[attr-defined]  # set by TenantMiddleware
        first_day=q["firstDay"],
        last_day=q["lastDay"],
        by=q["by"],
        calendar=q["calendar"],
        language=q["language"],
    )


def _schema(operation_id: str, response: Any) -> Callable[[View], View]:
    return extend_schema(
        operation_id=operation_id,
        tags=["reports"],
        parameters=[PeriodQuerySerializer],
        responses={200: response, **problems(400, 403)},
    )


def _export_schema(operation_id: str) -> Callable[[View], View]:
    return extend_schema(
        operation_id=operation_id,
        tags=["reports"],
        parameters=[ExportQuerySerializer],
        responses={
            (200, XLSX): OpenApiResponse(response=OpenApiTypes.BINARY),
            **problems(400, 403),
        },
    )


class SalesSummaryView(APIView):
    """R1: per day or month, bills, sales, discounts, what was given back, net sales and VAT."""

    permission_classes = (HasPerm(REPORTS_VIEW),)

    @_schema("reportsSalesSummary", SalesSummarySerializer)
    def get(self, request: Request) -> Response:
        q = _period(request, PeriodQuerySerializer)
        table = tables.sales_summary(
            request.tenant,  # type: ignore[attr-defined]
            q["firstDay"],
            q["lastDay"],
            q["by"],
            q["calendar"],
        )
        return Response(SalesSummarySerializer(table).data)


class SalesSummaryExportView(APIView):
    permission_classes = (HasPerm(REPORTS_VIEW),)

    @_export_schema("reportsSalesSummaryExport")
    def get(self, request: Request) -> HttpResponse:
        e = _export(request, "sales-summary")
        table = tables.sales_summary(e.tenant, e.first_day, e.last_day, e.by, e.calendar)
        return _excel(e, exports.sales_summary(e, table.rows))


class PaymentsView(APIView):
    """R3: per day or month, money by how it was paid: cash, QR, credit, given back, received."""

    permission_classes = (HasPerm(REPORTS_VIEW),)

    @_schema("reportsPayments", PaymentMethodsSerializer)
    def get(self, request: Request) -> Response:
        q = _period(request, PeriodQuerySerializer)
        table = tables.payments(
            request.tenant,  # type: ignore[attr-defined]
            q["firstDay"],
            q["lastDay"],
            q["by"],
            q["calendar"],
        )
        return Response(PaymentMethodsSerializer(table).data)


class PaymentsExportView(APIView):
    permission_classes = (HasPerm(REPORTS_VIEW),)

    @_export_schema("reportsPaymentsExport")
    def get(self, request: Request) -> HttpResponse:
        e = _export(request, "payments")
        table = tables.payments(e.tenant, e.first_day, e.last_day, e.by, e.calendar)
        return _excel(e, exports.payments(e, table.rows))


class ItemsView(APIView):
    """R2: pieces sold and brought back, and net sales, per design, size, colour or category."""

    permission_classes = (HasPerm(REPORTS_VIEW),)

    @extend_schema(
        operation_id="reportsItems",
        tags=["reports"],
        parameters=[ItemsQuerySerializer],
        responses={200: ItemsSerializer, **problems(400, 403)},
    )
    def get(self, request: Request) -> Response:
        q = _period(request, ItemsQuerySerializer)
        table = tables.items(
            request.tenant,  # type: ignore[attr-defined]
            q["firstDay"],
            q["lastDay"],
            q["group"],
            show_cost=has_perm(request, COST_PRICE_VIEW),
        )
        return Response(ItemsSerializer(table).data)


class ItemsExportView(APIView):
    permission_classes = (HasPerm(REPORTS_VIEW),)

    @extend_schema(
        operation_id="reportsItemsExport",
        tags=["reports"],
        parameters=[ItemsExportQuerySerializer],
        responses={
            (200, XLSX): OpenApiResponse(response=OpenApiTypes.BINARY),
            **problems(400, 403),
        },
    )
    def get(self, request: Request) -> HttpResponse:
        q = _period(request, ItemsExportQuerySerializer)
        show_cost = has_perm(request, COST_PRICE_VIEW)
        e = exports.Export(
            report="items",
            tenant=request.tenant,  # type: ignore[attr-defined]
            first_day=q["firstDay"],
            last_day=q["lastDay"],
            by="day",
            calendar=q["calendar"],
            language=q["language"],
        )
        table = tables.items(e.tenant, e.first_day, e.last_day, q["group"], show_cost=show_cost)
        return _excel(e, exports.items(e, table.rows, q["group"], show_cost))


def _query(request: Request, serializer: type[Any]) -> dict[str, Any]:
    query = serializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    return dict(query.validated_data)


def _today_export(request: Request, report: str, q: dict[str, Any]) -> exports.Export:
    """Today's stock: the file is named for today."""
    today = timezone.now().astimezone(NEPAL).date()
    return exports.Export(
        report=report,
        tenant=request.tenant,  # type: ignore[attr-defined]
        first_day=today,
        last_day=today,
        by="day",
        calendar=q["calendar"],
        language=q["language"],
    )


def _file_schema(operation_id: str, parameters: type[Any]) -> Callable[[View], View]:
    return extend_schema(
        operation_id=operation_id,
        tags=["reports"],
        parameters=[parameters],
        responses={
            (200, XLSX): OpenApiResponse(response=OpenApiTypes.BINARY),
            **problems(400, 403),
        },
    )


class SlowMoversView(APIView):
    """R4: designs in stock that sold nothing for 30, 60 or 90 days, the longest unsold first."""

    permission_classes = (HasPerm(REPORTS_VIEW),)

    @extend_schema(
        operation_id="reportsSlowMovers",
        tags=["reports"],
        parameters=[SlowMoversQuerySerializer],
        responses={200: SlowMoversSerializer, **problems(400, 403)},
    )
    def get(self, request: Request) -> Response:
        q = _query(request, SlowMoversQuerySerializer)
        found = stock.slow_movers(
            request.tenant,  # type: ignore[attr-defined]
            q["days"],
            show_cost=has_perm(request, COST_PRICE_VIEW),
        )
        return Response(SlowMoversSerializer(found).data)


class SlowMoversExportView(APIView):
    permission_classes = (HasPerm(REPORTS_VIEW),)

    @_file_schema("reportsSlowMoversExport", SlowMoversExportQuerySerializer)
    def get(self, request: Request) -> HttpResponse:
        q = _query(request, SlowMoversExportQuerySerializer)
        e = _today_export(request, "slow-movers", q)
        found = stock.slow_movers(e.tenant, q["days"], show_cost=has_perm(request, COST_PRICE_VIEW))
        return _excel(e, exports.slow_movers(e, found))


class StockValueView(APIView):
    """R5: today's stock at cost and at selling price, per design, size, colour or category.
    Only for those who may see cost prices."""

    permission_classes = (HasPerm(REPORTS_VIEW), HasPerm(COST_PRICE_VIEW))

    @extend_schema(
        operation_id="reportsStockValue",
        tags=["reports"],
        parameters=[StockValueQuerySerializer],
        responses={200: StockValueSerializer, **problems(400, 403)},
    )
    def get(self, request: Request) -> Response:
        q = _query(request, StockValueQuerySerializer)
        found = stock.stock_value(request.tenant, q["group"])  # type: ignore[attr-defined]
        return Response(StockValueSerializer(found).data)


class StockValueExportView(APIView):
    permission_classes = (HasPerm(REPORTS_VIEW), HasPerm(COST_PRICE_VIEW))

    @_file_schema("reportsStockValueExport", StockValueExportQuerySerializer)
    def get(self, request: Request) -> HttpResponse:
        q = _query(request, StockValueExportQuerySerializer)
        e = _today_export(request, "stock-value", q)
        return _excel(
            e, exports.stock_value(e, stock.stock_value(e.tenant, q["group"]), q["group"])
        )


class PurchasesView(APIView):
    """R6: per supplier, purchases dated in the period, what was paid in it, and what is owed now.
    Purchase amounts are cost prices: only for those who may see them."""

    permission_classes = (HasPerm(REPORTS_VIEW), HasPerm(COST_PRICE_VIEW))

    @extend_schema(
        operation_id="reportsPurchases",
        tags=["reports"],
        parameters=[DashboardQuerySerializer],
        responses={200: PurchasesSerializer, **problems(400, 403)},
    )
    def get(self, request: Request) -> Response:
        q = _query(request, DashboardQuerySerializer)
        found = purchases.purchases(
            request.tenant,  # type: ignore[attr-defined]
            q["firstDay"],
            q["lastDay"],
        )
        return Response(PurchasesSerializer(found).data)


class PurchasesExportView(APIView):
    permission_classes = (HasPerm(REPORTS_VIEW), HasPerm(COST_PRICE_VIEW))

    @_file_schema("reportsPurchasesExport", PurchasesExportQuerySerializer)
    def get(self, request: Request) -> HttpResponse:
        q = _query(request, PurchasesExportQuerySerializer)
        e = exports.Export(
            report="purchases",
            tenant=request.tenant,  # type: ignore[attr-defined]
            first_day=q["firstDay"],
            last_day=q["lastDay"],
            by="day",
            calendar=q["calendar"],
            language=q["language"],
        )
        found = purchases.purchases(e.tenant, e.first_day, e.last_day)
        return _excel(e, exports.purchases(e, found))
