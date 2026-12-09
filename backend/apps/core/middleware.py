"""Answers from the API are never kept in a cache (ASVS 8.2.1, Phase 3A). They hold sales, costs
and customers' credit, and a shared computer's browser or a proxy must not keep a copy. The app
keeps what it needs offline in the device's own store (Dexie); photos are not under /api/."""

from collections.abc import Callable

from django.http import HttpRequest, HttpResponse
from django.utils.cache import patch_cache_control


class NoStoreMiddleware:
    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        response = self.get_response(request)
        if request.path.startswith("/api/"):
            patch_cache_control(response, no_store=True)
        return response
