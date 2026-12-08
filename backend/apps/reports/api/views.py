from drf_spectacular.utils import extend_schema
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permission_codes import REPORTS_VIEW
from apps.accounts.permissions import HasPerm
from apps.core.schema import problems
from apps.tenancy.models import Tenant

from .. import selectors
from .serializers import DashboardQuerySerializer, DashboardSerializer


class DashboardView(APIView):
    """The owner's Home: sales, cash and QR, best sellers, low stock and the latest bills."""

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
            tenant, query.validated_data["firstDay"], query.validated_data["lastDay"]
        )
        return Response(DashboardSerializer(found).data)
