from django.http import HttpRequest, HttpResponse
from django.test import RequestFactory

from apps.core.middleware import RealIpMiddleware


def test_the_address_caddy_found_replaces_the_proxy_address() -> None:
    seen: list[str] = []

    def view(request: HttpRequest) -> HttpResponse:
        seen.append(request.META["REMOTE_ADDR"])
        return HttpResponse()

    middleware = RealIpMiddleware(view)
    middleware(RequestFactory().get("/", REMOTE_ADDR="172.18.0.5", HTTP_X_REAL_IP="27.34.1.9"))
    middleware(RequestFactory().get("/", REMOTE_ADDR="172.18.0.5"))
    assert seen == ["27.34.1.9", "172.18.0.5"]
