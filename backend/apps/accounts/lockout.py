"""What a locked-out login gets back (django-axes calls this; AXES_LOCKOUT_CALLABLE)."""

from typing import Any

from django.http import HttpRequest, HttpResponse, JsonResponse

from apps.core.problems import problem_response


def lockout_response(
    request: HttpRequest, original_response: HttpResponse | None, credentials: dict[str, Any]
) -> JsonResponse:
    # Same contract code the frontend already translates ("Too many failed attempts…").
    return problem_response(429, "account_locked", "Too many failed attempts")
