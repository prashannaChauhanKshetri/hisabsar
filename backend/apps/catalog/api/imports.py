"""Importing products from a file (1G): the template, the preview and the import."""

import hashlib
from typing import Any, Literal

from django.http import HttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import (
    OpenApiParameter,
    OpenApiResponse,
    extend_schema,
    extend_schema_field,
)
from rest_framework import serializers, status
from rest_framework.parsers import MultiPartParser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permission_codes import CATALOG_EDIT
from apps.accounts.permissions import HasPerm
from apps.core.schema import problems
from apps.tenancy.models import Tenant

from .. import services
from ..import_file import MAX_FILE_BYTES, TEMPLATE_HEADERS, ParsedFile, read_file, template
from ..services import IMPORT_PROBLEM_CODES, ImportIn, ImportPlan

MAX_PROBLEMS = 500
SAMPLE_LINES = 50
COLUMNS = list(TEMPLATE_HEADERS)


def _tenant(request: Request) -> Tenant:
    tenant: Tenant = request.tenant  # type: ignore[attr-defined]  # set by TenantMiddleware
    return tenant


class ImportFileSerializer(serializers.Serializer[Any]):
    file = serializers.FileField(help_text="An .xlsx or a UTF-8 .csv, up to 5 MB and 10,000 rows")


class ImportSerializer(ImportFileSerializer):
    clientUuid = serializers.UUIDField(help_text="Made by the browser; sending it again is safe")


class ImportProblemSerializer(serializers.Serializer[Any]):
    row = serializers.IntegerField(help_text="As the spreadsheet numbers it; the header is row 1")
    column = serializers.ChoiceField(choices=COLUMNS)
    code = serializers.ChoiceField(choices=list(IMPORT_PROBLEM_CODES))
    otherRow = serializers.IntegerField(source="other_row", allow_null=True)


class ImportLineSerializer(serializers.Serializer[Any]):
    row = serializers.IntegerField()
    code = serializers.CharField()
    name = serializers.CharField()
    size = serializers.CharField()
    colour = serializers.CharField()
    priceNpr = serializers.IntegerField(source="price_npr")
    costNpr = serializers.IntegerField(source="cost_npr", allow_null=True)
    stock = serializers.IntegerField()
    barcode = serializers.CharField(help_text="Empty: Hisabsar makes one")
    exists = serializers.BooleanField(help_text="Already in Hisabsar: left as it is (I1)")


class ImportPreviewSerializer(serializers.Serializer[Any]):
    rows = serializers.IntegerField()
    newProducts = serializers.IntegerField(source="new_products")
    existingProducts = serializers.IntegerField(source="existing_products")
    newVariants = serializers.SerializerMethodField()
    existingVariants = serializers.SerializerMethodField()
    stockUnits = serializers.IntegerField(source="stock_units")
    newCategories = serializers.ListField(child=serializers.CharField(), source="new_categories")
    newSizes = serializers.ListField(child=serializers.CharField(), source="new_sizes")
    newColours = serializers.ListField(child=serializers.CharField(), source="new_colours")
    ignoredColumns = serializers.ListField(child=serializers.CharField(), source="ignored_columns")
    problemCount = serializers.SerializerMethodField()
    problems = serializers.SerializerMethodField(help_text=f"The first {MAX_PROBLEMS}")
    lines = serializers.SerializerMethodField(help_text=f"The first {SAMPLE_LINES} rows")

    @extend_schema_field(OpenApiTypes.INT)
    def get_newVariants(self, plan: ImportPlan) -> int:  # DRF's naming
        return len(plan.new_lines)

    @extend_schema_field(OpenApiTypes.INT)
    def get_existingVariants(self, plan: ImportPlan) -> int:
        return len(plan.lines) - len(plan.new_lines)

    @extend_schema_field(OpenApiTypes.INT)
    def get_problemCount(self, plan: ImportPlan) -> int:
        return len(plan.problems)

    @extend_schema_field(ImportProblemSerializer(many=True))
    def get_problems(self, plan: ImportPlan) -> Any:
        return ImportProblemSerializer(plan.problems[:MAX_PROBLEMS], many=True).data

    @extend_schema_field(ImportLineSerializer(many=True))
    def get_lines(self, plan: ImportPlan) -> Any:
        return ImportLineSerializer(plan.lines[:SAMPLE_LINES], many=True).data


class ImportBatchSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    fileName = serializers.CharField(source="file_name")
    products = serializers.IntegerField()
    variants = serializers.IntegerField()
    stockUnits = serializers.IntegerField(source="stock_units")
    createdAt = serializers.DateTimeField(source="created_at")


def _read(
    request: Request, serializer: type[ImportFileSerializer]
) -> tuple[Any, bytes, ParsedFile]:
    data = serializer(data=request.data)
    data.is_valid(raise_exception=True)
    upload = data.validated_data["file"]
    content = upload.read(MAX_FILE_BYTES + 1)
    return data.validated_data, content, read_file(upload.name or "", content)


class ImportTemplateView(APIView):
    """The file to fill in, with the headers Hisabsar reads."""

    permission_classes = (HasPerm(CATALOG_EDIT),)

    @extend_schema(
        operation_id="catalogImportTemplate",
        tags=["catalog"],
        parameters=[OpenApiParameter("kind", str, enum=["xlsx", "csv"], required=True)],
        responses={
            (200, "application/octet-stream"): OpenApiResponse(response=OpenApiTypes.BINARY),
            **problems(403),
        },
    )
    def get(self, request: Request) -> HttpResponse:
        kind: Literal["xlsx", "csv"] = (
            "csv" if request.query_params.get("kind") == "csv" else "xlsx"
        )
        content_type = (
            "text/csv; charset=utf-8"
            if kind == "csv"
            else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )
        response = HttpResponse(template(kind), content_type=content_type)
        response["Content-Disposition"] = f'attachment; filename="hisabsar-products.{kind}"'
        return response


class ImportPreviewView(APIView):
    """What the file would add, and every problem in it. Saves nothing."""

    permission_classes = (HasPerm(CATALOG_EDIT),)
    parser_classes = (MultiPartParser,)

    @extend_schema(
        operation_id="catalogImportPreview",
        tags=["catalog"],
        request={"multipart/form-data": ImportFileSerializer},
        responses={200: ImportPreviewSerializer, **problems(400, 403, 413)},
    )
    def post(self, request: Request) -> Response:
        _, _, parsed = _read(request, ImportFileSerializer)
        plan = services.plan_import(_tenant(request), parsed)
        return Response(ImportPreviewSerializer(plan).data)


class ImportView(APIView):
    """Save everything the file adds, or nothing (A15)."""

    permission_classes = (HasPerm(CATALOG_EDIT),)
    parser_classes = (MultiPartParser,)

    @extend_schema(
        operation_id="catalogImport",
        tags=["catalog"],
        request={"multipart/form-data": ImportSerializer},
        responses={201: ImportBatchSerializer, **problems(400, 403, 413)},
        description=(
            "The same checks as the preview; any problem refuses the whole file "
            "(import_has_problems). Sending the same clientUuid again returns the first import."
        ),
    )
    def post(self, request: Request) -> Response:
        fields, content, parsed = _read(request, ImportSerializer)
        batch = services.import_products(
            tenant=_tenant(request),
            user=request.user,  # type: ignore[arg-type]
            parsed=parsed,
            data=ImportIn(
                client_uuid=fields["clientUuid"],
                file_name=fields["file"].name or "",
                sha256=hashlib.sha256(content).hexdigest(),
            ),
        )
        return Response(ImportBatchSerializer(batch).data, status=status.HTTP_201_CREATED)
