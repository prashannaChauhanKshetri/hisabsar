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


class RealIpMiddleware:
    """Production only: the visitor's address, as Hisabsar's own Caddy found it (Phase 0c).

    Behind Cloudflare and two Caddy servers, REMOTE_ADDR is the web container. Caddy always replaces
    X-Real-IP with the address it worked out from Cloudflare's header (it trusts that header only
    from Cloudflare's own servers), and the API port is not reachable from outside, so a visitor
    cannot choose their own address. The login lockout, the audit log and the /shop rate limit read
    REMOTE_ADDR, so they see the real visitor.
    """

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        real_ip = request.META.get("HTTP_X_REAL_IP", "").strip()
        if real_ip:
            request.META["REMOTE_ADDR"] = real_ip
        return self.get_response(request)
