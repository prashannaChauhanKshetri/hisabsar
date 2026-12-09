"""The login API, end to end through the real middleware stack (tenant, CSRF, axes, sessions)."""

from typing import Any

import pytest
from axes.models import AccessAttempt
from django.contrib.sessions.backends.db import SessionStore
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import URLPattern, URLResolver, get_resolver
from rest_framework.settings import api_settings
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.core.testing import OWNER, Browser
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Tenant

pytestmark = pytest.mark.django_db


def test_logged_out_visitor_gets_401_and_a_csrf_cookie(shops: Any) -> None:
    browser = Browser()
    response = browser.me()
    assert response.status_code == 401
    assert response.json()["code"] == "not_authenticated"
    assert "csrftoken" in browser.client.cookies


def test_login_needs_the_csrf_token(shops: Any) -> None:
    response = APIClient(enforce_csrf_checks=True, HTTP_HOST="femina.localhost").post(
        "/api/v1/auth/login", OWNER, format="json"
    )
    assert response.status_code == 403
    assert response.json()["code"] == "permission_denied"


def test_owner_logs_in_and_sees_the_session(shops: tuple[Tenant, Tenant]) -> None:
    femina, _ = shops
    browser = Browser()
    response = browser.log_in(email="Owner@Femina.test")  # email case does not matter
    assert response.status_code == 200
    body = response.json()
    assert body["user"]["fullName"] == "Sunita Thapa"
    assert body["user"]["email"] == "owner@femina.test"
    assert body["tenant"] == {"slug": "femina", "name": "Femina", "logoUrl": None}
    assert "sales.create" in body["permissions"]
    assert browser.me().json() == body

    with tenant_context(femina):
        assert AuditLog.objects.for_tenant(femina).filter(action="login").count() == 1


@pytest.mark.parametrize(
    ("email", "password"),
    [(OWNER["email"], "wrong-password"), ("nobody@femina.test", OWNER["password"])],
)
def test_wrong_password_and_unknown_email_look_the_same(
    shops: Any, email: str, password: str
) -> None:
    response = Browser().log_in(email=email, password=password)
    assert response.status_code == 401
    assert response.json()["code"] == "invalid_credentials"


def test_validation_errors_name_the_field(shops: Any) -> None:
    response = Browser().post("/auth/login", {"email": "not-an-email"})
    assert response.status_code == 400
    fields = {e["field"] for e in response.json()["errors"]}
    assert fields == {"email", "password"}


def test_a_femina_owner_cannot_log_in_to_another_shop(shops: Any) -> None:
    response = Browser(shop="other").log_in()
    assert response.status_code == 401
    assert response.json()["code"] == "invalid_credentials"


def test_a_femina_session_is_not_a_session_in_another_shop(shops: Any) -> None:
    femina = Browser()
    assert femina.log_in().status_code == 200
    stolen = APIClient(HTTP_HOST="other.localhost")
    stolen.cookies = femina.client.cookies  # even with the session cookie copied across
    assert stolen.get("/api/v1/auth/me").status_code == 401


def test_five_wrong_passwords_lock_that_email_from_that_ip(shops: Any) -> None:
    browser = Browser(ip="10.0.0.1")
    for _ in range(4):
        assert browser.log_in(password="wrong-password").status_code == 401
    # The 5th failure locks the pair at once (django-axes locks when the limit is reached).
    assert browser.log_in(password="wrong-password").status_code == 429
    locked = browser.log_in()  # even the right password, while locked
    assert locked.status_code == 429
    assert locked.json()["code"] == "account_locked"
    # Failures are counted under the email, not None (axes sees two different credential keys).
    assert set(AccessAttempt.objects.values_list("username", flat=True)) == {OWNER["email"]}
    # Someone at another address is not locked out: no remote lock-out of the owner.
    assert Browser(ip="10.0.0.2").log_in().status_code == 200


def test_logout_ends_the_session_and_is_recorded(shops: tuple[Tenant, Tenant]) -> None:
    femina, _ = shops
    browser = Browser()
    browser.log_in()
    assert browser.post("/auth/logout").status_code == 204
    assert browser.me().status_code == 401
    assert browser.post("/auth/logout").status_code == 204  # twice is fine
    with tenant_context(femina):
        assert AuditLog.objects.for_tenant(femina).filter(action="logout").count() == 1


def test_login_gives_a_new_session_id(shops: Any) -> None:
    """Session fixation: an id planted before login (a known cookie) is not the one logged in."""
    planted = SessionStore()
    planted["seen"] = True
    planted.create()
    key = str(planted.session_key)
    browser = Browser()
    browser.client.cookies["sessionid"] = key
    assert browser.log_in().status_code == 200
    assert browser.client.cookies["sessionid"].value != key
    assert not SessionStore().exists(key)


def test_log_out_everywhere_ends_every_session_of_that_person(
    shops: tuple[Tenant, Tenant],
) -> None:
    femina, _ = shops
    laptop, phone = Browser(), Browser(ip="10.0.0.2")
    assert laptop.log_in().status_code == 200
    assert phone.log_in().status_code == 200
    someone_else = Browser("other")
    assert someone_else.log_in(email="x@other.test").status_code == 200

    assert phone.post("/auth/logout-everywhere").status_code == 204
    assert phone.me().status_code == 401
    assert laptop.me().status_code == 401  # the other device, at its next request
    assert someone_else.me().status_code == 200  # another person is not touched
    with tenant_context(femina):
        entry = AuditLog.objects.for_tenant(femina).get(action="logout.everywhere")
    assert entry.ip == "10.0.0.2"

    assert laptop.log_in().status_code == 200  # logging in again works as before
    assert laptop.me().status_code == 200


def test_log_out_everywhere_needs_a_session_and_the_csrf_token(shops: Any) -> None:
    assert Browser().post("/auth/logout-everywhere").status_code == 401
    browser = Browser()
    browser.log_in()
    forged = browser.client.post("/api/v1/auth/logout-everywhere")  # no X-CSRFToken header
    assert forged.status_code == 403
    assert browser.me().status_code == 200


def test_who_am_i_stays_cheap(shops: Any) -> None:
    browser = Browser()
    browser.log_in()
    with CaptureQueriesContext(connection) as queries:
        assert browser.me().status_code == 200
    statements = [
        q["sql"] for q in queries if not q["sql"].startswith(("SAVEPOINT", "RELEASE SAVEPOINT"))
    ]
    # shop, set_config, session, user, membership (+role, user, shop joined), session save (the
    # 12 h idle timeout renews the session on every request). Fails on any N+1.
    assert len(statements) <= 6, statements


def _views(patterns: list[URLPattern | URLResolver]) -> list[Any]:
    found: list[Any] = []
    for p in patterns:
        if isinstance(p, URLResolver):
            found += _views(p.url_patterns)
        else:
            found.append(p.callback)
    return found


def test_every_api_view_declares_its_permission() -> None:
    """Plan §10.1: no view without an explicit permission (deny-by-default is not a declaration)."""
    missing = []
    for view in _views(get_resolver().url_patterns):
        cls = getattr(view, "cls", None) or getattr(view, "view_class", None)
        if cls is None:
            continue
        declared = "permission_classes" in vars(cls)
        if not declared or cls.permission_classes == api_settings.DEFAULT_PERMISSION_CLASSES:
            missing.append(f"{cls.__module__}.{cls.__name__}")
    assert missing == []
