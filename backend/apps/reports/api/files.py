"""The answer to every Excel download, in reports and in the cash book."""

from django.http import HttpResponse
from rest_framework.request import Request

from .. import services
from ..exports import Export

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def excel_response(request: Request, export: Export, content: bytes) -> HttpResponse:
    """The file, named for the report and its days, and its entry in the audit log."""
    services.record_download(request._request, export)
    response = HttpResponse(content, content_type=XLSX)
    response["Content-Disposition"] = f'attachment; filename="{export.filename}"'
    return response
