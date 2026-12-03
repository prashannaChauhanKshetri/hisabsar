"""Test helpers shared by every app's tests (imported by tests only, never by app code)."""

from typing import Any

from rest_framework.test import APIClient

OWNER = {"email": "owner@femina.test", "password": "femina-demo-2083"}


class Browser:
    """A client on one shop's address, behaving like the SPA: CSRF cookie first, then the header."""

    def __init__(self, shop: str = "femina", ip: str = "127.0.0.1") -> None:
        self.client = APIClient(
            enforce_csrf_checks=True, HTTP_HOST=f"{shop}.localhost", REMOTE_ADDR=ip
        )

    def me(self) -> Any:
        return self.client.get("/api/v1/auth/me")

    def _token(self) -> str:
        if "csrftoken" not in self.client.cookies:
            self.me()  # the app always asks "who am I?" first; that sets the CSRF cookie
        return str(self.client.cookies["csrftoken"].value)

    def post(self, path: str, data: dict[str, Any] | None = None) -> Any:
        return self.client.post(
            f"/api/v1{path}", data or {}, format="json", HTTP_X_CSRFTOKEN=self._token()
        )

    def upload(self, path: str, data: dict[str, Any]) -> Any:
        """multipart/form-data, as a browser sends a file."""
        return self.client.post(
            f"/api/v1{path}", data, format="multipart", HTTP_X_CSRFTOKEN=self._token()
        )

    def delete(self, path: str) -> Any:
        return self.client.delete(f"/api/v1{path}", HTTP_X_CSRFTOKEN=self._token())

    def patch(self, path: str, data: dict[str, Any]) -> Any:
        return self.client.patch(
            f"/api/v1{path}", data, format="json", HTTP_X_CSRFTOKEN=self._token()
        )

    def get(self, path: str) -> Any:
        """`/products`, or a full URL such as a page's `next` link."""
        full = path.startswith(("http://", "https://", "/api/"))
        return self.client.get(path if full else f"/api/v1{path}")

    def log_in(self, email: str = OWNER["email"], password: str = OWNER["password"]) -> Any:
        return self.post("/auth/login", {"email": email, "password": password})
