import pytest
from rest_framework.test import APIClient


def test_health_answers_without_login_or_database() -> None:
    response = APIClient().get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.django_db
def test_ready_checks_the_database() -> None:
    response = APIClient().get("/api/v1/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}
