from uuid import UUID

from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permission_codes import CUSTOMERS_MANAGE, LEDGERS_VIEW, PAYMENTS_RECEIVE
from apps.accounts.permissions import HasPerm, PermsByMethod
from apps.core.pagination import BillCursorPagination, HisabsarCursorPagination, OffsetPagination
from apps.core.problems import ProblemError
from apps.core.schema import problems
from apps.tenancy.models import Register, Tenant

from .. import selectors, services
from ..models import Customer
from ..services import ReceiveIn
from .serializers import (
    CustomerBillPageSerializer,
    CustomerBillSerializer,
    CustomerInSerializer,
    CustomerLedgerEntrySerializer,
    CustomerLedgerPageSerializer,
    CustomerPageSerializer,
    CustomerPaymentInSerializer,
    CustomerQuerySerializer,
    CustomerReasonInSerializer,
    CustomerSerializer,
)

NOT_FOUND = ProblemError(status_code=404, code="not_found", title="Not found")


def _tenant(request: Request) -> Tenant:
    tenant: Tenant = request.tenant  # type: ignore[attr-defined]  # set by TenantMiddleware
    return tenant


def _customer_or_404(tenant: Tenant, customer_id: UUID) -> Customer:
    found = selectors.customer(tenant, customer_id)
    if found is None:
        raise NOT_FOUND
    return found


class CustomersView(APIView):
    permission_classes = (PermsByMethod({"GET": LEDGERS_VIEW, "POST": CUSTOMERS_MANAGE}),)

    @extend_schema(
        operation_id="customersList",
        tags=["customers"],
        parameters=[
            CustomerQuerySerializer,
            OpenApiParameter("offset", int, required=False),
            OpenApiParameter("limit", int, required=False),
        ],
        responses={200: CustomerPageSerializer, **problems(400, 403)},
        description="Customers, those who owe most first, with what is overdue.",
    )
    def get(self, request: Request) -> Response:
        query = CustomerQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        q = query.validated_data
        rows = selectors.customers(
            _tenant(request), search=q.get("search", "").strip(), show=q["show"]
        )
        paginator = OffsetPagination()
        page = paginator.paginate_queryset(rows, request, self) or []
        return paginator.get_paginated_response(CustomerSerializer(page, many=True).data)

    @extend_schema(
        operation_id="customersCreate",
        tags=["customers"],
        request=CustomerInSerializer,
        responses={201: CustomerSerializer, **problems(400, 403, 409)},
        description="A phone number belongs to one customer (phone_taken otherwise).",
    )
    def post(self, request: Request) -> Response:
        data = CustomerInSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        tenant = _tenant(request)
        fields = {k: v for k, v in data.validated_data.items() if k != "is_active"}
        made = services.create_customer(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            fields=fields,
        )
        return Response(CustomerSerializer(_customer_or_404(tenant, made.pk)).data, status=201)


class CustomerDetailView(APIView):
    permission_classes = (PermsByMethod({"GET": LEDGERS_VIEW, "PATCH": CUSTOMERS_MANAGE}),)

    @extend_schema(
        operation_id="customersDetail",
        tags=["customers"],
        responses={200: CustomerSerializer, **problems(403, 404)},
    )
    def get(self, request: Request, customer_id: UUID) -> Response:
        return Response(CustomerSerializer(_customer_or_404(_tenant(request), customer_id)).data)

    @extend_schema(
        operation_id="customersUpdate",
        tags=["customers"],
        request=CustomerInSerializer(partial=True),
        responses={200: CustomerSerializer, **problems(400, 403, 404, 409)},
        description="Send only what changed. isActive false: hidden from the counter.",
    )
    def patch(self, request: Request, customer_id: UUID) -> Response:
        tenant = _tenant(request)
        _customer_or_404(tenant, customer_id)
        data = CustomerInSerializer(data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        services.update_customer(
            tenant=tenant, customer_id=customer_id, changes=dict(data.validated_data)
        )
        return Response(CustomerSerializer(_customer_or_404(tenant, customer_id)).data)


class CustomerLedgerView(APIView):
    permission_classes = (HasPerm(LEDGERS_VIEW),)

    @extend_schema(
        operation_id="customersLedger",
        tags=["customers"],
        parameters=[
            OpenApiParameter("cursor", str, required=False),
            OpenApiParameter("limit", int, required=False),
        ],
        responses={200: CustomerLedgerPageSerializer, **problems(403, 404)},
        description="The customer's statement, newest first, with the balance after each line.",
    )
    def get(self, request: Request, customer_id: UUID) -> Response:
        tenant = _tenant(request)
        _customer_or_404(tenant, customer_id)
        paginator = HisabsarCursorPagination()
        rows = selectors.ledger(tenant, customer_id)
        page = paginator.paginate_queryset(rows, request, self) or []
        return paginator.get_paginated_response(CustomerLedgerEntrySerializer(page, many=True).data)


class CustomerBillsView(APIView):
    permission_classes = (HasPerm(LEDGERS_VIEW),)

    @extend_schema(
        operation_id="customersBills",
        tags=["customers"],
        parameters=[
            OpenApiParameter("cursor", str, required=False),
            OpenApiParameter("limit", int, required=False),
        ],
        responses={200: CustomerBillPageSerializer, **problems(403, 404)},
        description="The bills that named this customer, newest first.",
    )
    def get(self, request: Request, customer_id: UUID) -> Response:
        tenant = _tenant(request)
        _customer_or_404(tenant, customer_id)
        paginator = BillCursorPagination()
        rows = selectors.bills(tenant, customer_id)
        page = paginator.paginate_queryset(rows, request, self) or []
        return paginator.get_paginated_response(CustomerBillSerializer(page, many=True).data)


class CustomerPaymentsView(APIView):
    permission_classes = (HasPerm(PAYMENTS_RECEIVE),)

    @extend_schema(
        operation_id="customersReceive",
        tags=["customers"],
        request=CustomerPaymentInSerializer,
        responses={200: CustomerSerializer, **problems(400, 403, 404, 409)},
        description=(
            "Receive what the customer owes, in part or in full (more_than_owed otherwise). Cash "
            "goes into the drawer of registerId and counts at its Day close; QR in its QR check. "
            "Answers with the customer as they are now."
        ),
    )
    def post(self, request: Request, customer_id: UUID) -> Response:
        tenant = _tenant(request)
        _customer_or_404(tenant, customer_id)
        data = CustomerPaymentInSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        register: Register | None = None
        if v.get("registerId"):
            register = (
                Register.objects.for_tenant(tenant)
                .filter(pk=v["registerId"], is_active=True)
                .first()
            )
            if register is None:
                raise ProblemError(
                    status_code=400,
                    code="unknown_register",
                    title="This counter is not in the shop",
                )
        services.receive_payment(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            data=ReceiveIn(
                client_uuid=v["clientUuid"],
                customer_id=customer_id,
                amount_npr=v["amountNpr"],
                method=v["method"],
                register=register,
                received_at=v["receivedAt"],
                note=v["note"],
            ),
        )
        return Response(CustomerSerializer(_customer_or_404(tenant, customer_id)).data)


class CustomerPaymentReverseView(APIView):
    permission_classes = (HasPerm(PAYMENTS_RECEIVE),)

    @extend_schema(
        operation_id="customersPaymentReverse",
        tags=["customers"],
        request=CustomerReasonInSerializer,
        responses={200: CustomerSerializer, **problems(400, 403, 404)},
        description=(
            "A payment entered wrongly: kept, marked reversed, and owed again. Cash leaves the "
            "expected cash of its counter's day only while that day is open."
        ),
    )
    def post(self, request: Request, customer_id: UUID, payment_id: UUID) -> Response:
        tenant = _tenant(request)
        _customer_or_404(tenant, customer_id)
        data = CustomerReasonInSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        payment = services.reverse_payment(
            tenant=tenant,
            user=request.user,  # type: ignore[arg-type]
            payment_id=payment_id,
            reason=data.validated_data["reason"],
        )
        if payment is None or payment.customer_id != customer_id:
            raise NOT_FOUND
        return Response(CustomerSerializer(_customer_or_404(tenant, customer_id)).data)
