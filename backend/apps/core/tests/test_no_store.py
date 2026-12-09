"""API answers are never cached (ASVS 8.2.1): logged out, logged in, and Excel files alike."""

from typing import Any

import pytest

from apps.core.testing import Browser

pytestmark = pytest.mark.django_db


def test_api_answers_say_no_store(shops: Any) -> None:
    browser = Browser()
    assert browser.me()["Cache-Control"] == "no-store"  # 401, logged out
    browser.log_in()
    for path in ("/auth/me", "/products", "/reports/stock-value:export"):
        response = browser.get(path)
        assert response.status_code == 200, path
        assert response["Cache-Control"] == "no-store", path
