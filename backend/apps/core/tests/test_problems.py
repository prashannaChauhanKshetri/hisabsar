from typing import Any

import pytest
from rest_framework import exceptions, serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.test import APIRequestFactory

from apps.core.problems import ProblemError


class _LineSerializer(serializers.Serializer[Any]):
    qty = serializers.IntegerField(min_value=1)


class _SaleSerializer(serializers.Serializer[Any]):
    email = serializers.EmailField()
    lines = _LineSerializer(many=True)


def _call(exc: Exception) -> Response:
    @api_view(["POST"])
    @permission_classes([AllowAny])
    def view(request: Request) -> Response:
        raise exc

    response: Response = view(APIRequestFactory().post("/x", {}, format="json"))
    response.render()  # Content-Type is set when the response is rendered
    return response


def test_business_error_keeps_its_code_and_status() -> None:
    response = _call(ProblemError(status_code=429, code="account_locked", title="Locked"))
    assert response.status_code == 429
    assert response["Content-Type"].startswith("application/problem+json")
    assert response.data == {
        "type": "https://hisabsar.com/problems/account_locked",
        "title": "Locked",
        "status": 429,
        "code": "account_locked",
    }


def test_validation_errors_become_field_codes_not_messages() -> None:
    serializer = _SaleSerializer(data={"email": "nope", "lines": [{"qty": 0}]})
    with pytest.raises(exceptions.ValidationError) as caught:
        serializer.is_valid(raise_exception=True)
    response = _call(caught.value)
    assert response.status_code == 400
    assert response.data["code"] == "validation_error"
    assert {"field": "email", "code": "invalid"} in response.data["errors"]
    assert {"field": "lines[0].qty", "code": "min_value"} in response.data["errors"]


def test_not_logged_in_is_401_even_with_session_auth() -> None:
    @api_view(["GET"])
    @permission_classes([IsAuthenticated])
    def view(request: Request) -> Response:
        return Response({})

    response: Response = view(APIRequestFactory().get("/x"))
    # DRF would say 403 here (no WWW-Authenticate header with session auth); the contract says 401.
    assert response.status_code == 401
    assert response.data["code"] == "not_authenticated"


@pytest.mark.parametrize(
    ("exc", "status", "code"),
    [
        (exceptions.PermissionDenied(), 403, "permission_denied"),
        (exceptions.NotFound(), 404, "not_found"),
        (exceptions.Throttled(wait=30), 429, "throttled"),
    ],
)
def test_standard_errors_get_stable_codes(exc: Exception, status: int, code: str) -> None:
    response = _call(exc)
    assert (response.status_code, response.data["code"]) == (status, code)


def test_non_api_errors_are_left_to_django() -> None:
    with pytest.raises(ZeroDivisionError):
        _call(ZeroDivisionError())
