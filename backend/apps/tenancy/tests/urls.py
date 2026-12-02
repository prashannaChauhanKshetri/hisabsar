"""Test-only URLs: a view that reports which shop the request was scoped to."""

from django.db import connection
from django.http import HttpRequest, JsonResponse
from django.urls import include, path


def whoami(request: HttpRequest) -> JsonResponse:
    with connection.cursor() as cursor:
        cursor.execute("SELECT current_setting('app.tenant_id', true)")
        row = cursor.fetchone()
    return JsonResponse({"tenant": request.tenant.slug, "db_tenant": row[0] if row else None})  # type: ignore[attr-defined]


urlpatterns = [
    path("api/v1/whoami", whoami),
    path("api/v1/", include("apps.core.urls")),
]
