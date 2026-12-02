"""Health probes for the uptime monitor and deploys (plan §15)."""

from django.db import connection, transaction
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response


@transaction.non_atomic_requests  # liveness must not depend on the database
@extend_schema(exclude=True)  # server probes, not part of the app's API
@api_view(["GET"])
@permission_classes([AllowAny])  # public on purpose: says only "the process is up"
def health(request: Request) -> Response:
    return Response({"status": "ok"})


@extend_schema(exclude=True)
@api_view(["GET"])
@permission_classes([AllowAny])  # public on purpose: says only "the database answers"
def ready(request: Request) -> Response:
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
    return Response({"status": "ready"})
