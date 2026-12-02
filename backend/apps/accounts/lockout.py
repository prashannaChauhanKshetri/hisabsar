"""What a locked-out login gets back (django-axes calls this; AXES_LOCKOUT_CALLABLE)."""

from typing import Any

from django.http import HttpRequest, HttpResponse, JsonResponse

from apps.core.problems import problem_response


def lockout_response(
    request: HttpRequest, original_response: HttpResponse | None, credentials: dict[str, Any]
) -> JsonResponse:
    # Same contract code the frontend already translates ("Too many failed attempts…").
    return problem_response(429, "account_locked", "Too many failed attempts")


def axes_username(request: HttpRequest, credentials: dict[Any, Any] | None) -> str | None:
    """The email django-axes counts failures and locks by (AXES_USERNAME_CALLABLE).

    One failed login reaches axes twice with different keys: the lock check sees `username`, while
    Django's failure signal names it after USERNAME_FIELD (`email`). Axes' default reads one key
    only, so failures were stored under None and the lock never matched. Accept either.
    """
    for key, value in (credentials or {}).items():
        if str(key) in {"username", "email"} and value:
            return str(value).strip().lower()
    return None
