"""OpenAPI pieces shared by every endpoint (problem+json errors)."""

from typing import Any

from drf_spectacular.utils import OpenApiResponse
from rest_framework import serializers

from .problems import PROBLEM_CODES, PROBLEM_CONTENT_TYPE


class ProblemErrorItemSerializer(serializers.Serializer[Any]):
    field = serializers.CharField()
    code = serializers.CharField()


class ProblemSerializer(serializers.Serializer[Any]):
    """RFC 9457 problem details with a stable `code` the frontend translates."""

    type = serializers.CharField()
    title = serializers.CharField()
    status = serializers.IntegerField()
    detail = serializers.CharField(required=False)
    code = serializers.ChoiceField(choices=PROBLEM_CODES)

    def get_fields(self) -> dict[str, serializers.Field[Any, Any, Any, Any]]:
        # `errors` added here, not as a class attribute: that would shadow Serializer.errors.
        fields = super().get_fields()
        fields["errors"] = ProblemErrorItemSerializer(many=True, required=False)
        return fields


def problems(*statuses: int) -> dict[tuple[int, str], OpenApiResponse]:
    """`responses={**problems(400, 401)}` → those statuses documented as problem+json."""
    return {
        (status, PROBLEM_CONTENT_TYPE): OpenApiResponse(ProblemSerializer, description="Problem")
        for status in statuses
    }
