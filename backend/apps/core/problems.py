"""API errors as RFC 9457 problem details with a stable `code` (plan §9).

The frontend never shows server text: it translates `code` (frontend/src/locales/*). So a code, once
published, keeps its meaning forever. New situations get new codes.
"""

from typing import Any

from django.http import JsonResponse
from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

PROBLEM_CONTENT_TYPE = "application/problem+json"

# Every code the API can return. Published in the OpenAPI schema as the ProblemCode enum, so the
# frontend must translate each one (its typed i18n keys fail to compile otherwise).
PROBLEM_CODES = (
    "validation_error",
    "invalid_credentials",
    "account_locked",
    "not_authenticated",
    "permission_denied",
    "not_found",
    "method_not_allowed",
    "throttled",
    "tenant_not_found",
    "product_code_taken",
    "variant_exists",
    "no_outlet",
    "already_exists",
    "invalid_image",
    "image_too_large",
    "too_many_photos",
    "unknown_register",
    "bill_prefix_locked",
    "pan_required",
    "bill_cancelled",
    "bill_has_returns",
    "return_too_many",
    "day_changed",
    "reason_required",
    "import_unreadable",
    "import_too_large",
    "import_has_problems",
    "supplier_bill_exists",
    "more_than_owed",
    "phone_invalid",
    "phone_taken",
    "counter_needed",
    "error",
)


class ProblemError(exceptions.APIException):
    """Raise from services for a business error with its own code, e.g. invalid_credentials."""

    def __init__(self, *, status_code: int, code: str, title: str) -> None:
        super().__init__(detail=title, code=code)
        self.status_code = status_code
        self.problem_code = code
        self.title = title


def _code_for(exc: Exception) -> str:
    if isinstance(exc, ProblemError):
        return exc.problem_code
    if isinstance(exc, exceptions.ValidationError):
        return "validation_error"
    if isinstance(exc, exceptions.NotAuthenticated | exceptions.AuthenticationFailed):
        return "not_authenticated"
    if isinstance(exc, exceptions.PermissionDenied):
        return "permission_denied"
    if isinstance(exc, exceptions.NotFound):
        return "not_found"
    if isinstance(exc, exceptions.MethodNotAllowed):
        return "method_not_allowed"
    if isinstance(exc, exceptions.Throttled):
        return "throttled"
    return "error"


def _field_errors(detail: Any, prefix: str = "") -> list[dict[str, str]]:
    """Flatten DRF's nested validation detail into [{field, code}] (codes, not messages)."""
    if isinstance(detail, dict):
        out: list[dict[str, str]] = []
        for key, value in detail.items():
            # DRF 3.18 reports errors in a list of items as {index: errors}: show them as [index].
            # An error about a whole nested field ("at least one variant") belongs to that field.
            if key == "non_field_errors" and prefix:
                path = prefix
            elif isinstance(key, int):
                path = f"{prefix}[{key}]"
            else:
                path = f"{prefix}.{key}" if prefix else str(key)
            out += _field_errors(value, path)
        return out
    if isinstance(detail, list):
        out = []
        for i, item in enumerate(detail):
            nested = isinstance(item, dict | list)
            out += _field_errors(item, f"{prefix}[{i}]" if nested else prefix)
        return out
    return [{"field": prefix or "non_field_errors", "code": getattr(detail, "code", "invalid")}]


def problem_exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    response = drf_exception_handler(exc, context)
    if response is None:
        return None  # not an API error: Django's 500 handling (and Sentry, Phase 0c) takes over

    code = _code_for(exc)
    if code == "not_authenticated":
        # Session auth has no WWW-Authenticate challenge, so DRF answers 403. The contract (and the
        # frontend's login guard) expects 401 for "not logged in".
        response.status_code = status.HTTP_401_UNAUTHORIZED

    title = exc.title if isinstance(exc, ProblemError) else _title_of(exc)
    body: dict[str, Any] = {
        "type": f"https://hisabsar.com/problems/{code}",
        "title": title,
        "status": response.status_code,
        "code": code,
    }
    if isinstance(exc, exceptions.ValidationError):
        body["errors"] = _field_errors(exc.detail)
    response.data = body
    response.content_type = PROBLEM_CONTENT_TYPE
    return response


def _title_of(exc: Exception) -> str:
    if isinstance(exc, exceptions.ValidationError):
        return "Invalid input"
    detail = getattr(exc, "detail", None)
    return str(detail) if isinstance(detail, str) else exc.__class__.__name__


def problem_response(status_code: int, code: str, title: str) -> JsonResponse:
    """A problem+json response for code outside DRF views (e.g. middleware)."""
    body = {
        "type": f"https://hisabsar.com/problems/{code}",
        "title": title,
        "status": status_code,
        "code": code,
    }
    return JsonResponse(body, status=status_code, content_type=PROBLEM_CONTENT_TYPE)


def problem_drf_response(exc: ProblemError) -> Response:
    """Return a business error *without* raising it.

    Raising lets DRF's handler mark the request's transaction for rollback (ATOMIC_REQUESTS).
    That is right for most errors, but wrong when the request has already written something that
    must stay, such as django-axes' record of a failed login: rolled back, the lockout would never
    trigger.
    """
    body = {
        "type": f"https://hisabsar.com/problems/{exc.problem_code}",
        "title": exc.title,
        "status": exc.status_code,
        "code": exc.problem_code,
    }
    return Response(body, status=exc.status_code, content_type=PROBLEM_CONTENT_TYPE)
