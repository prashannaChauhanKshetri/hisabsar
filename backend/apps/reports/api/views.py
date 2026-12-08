from drf_spectacular.utils import extend_schema
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permission_codes import COST_PRICE_VIEW, LEDGERS_VIEW, REPORTS_VIEW
from apps.accounts.permissions import HasPerm, has_perm
from apps.core.schema import problems
from apps.tenancy.models import Tenant

from .. import selectors
from .serializers import DashboardQuerySerializer, DashboardSerializer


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
