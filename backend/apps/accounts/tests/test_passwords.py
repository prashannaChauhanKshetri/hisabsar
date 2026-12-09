"""Leaked passwords are refused; only 5 characters of the hash leave; a silent service is skipped.
No test reaches the real service: urlopen is replaced."""

import hashlib
from urllib.error import URLError
from urllib.request import Request

import pytest
from django.contrib.auth import password_validation
from django.core.exceptions import ValidationError

from apps.accounts.passwords import LeakedPasswordValidator

PASSWORD = "kurtha-shop-2083"
DIGEST = hashlib.sha1(PASSWORD.encode(), usedforsecurity=False).hexdigest().upper()


class Answer:
    def __init__(self, body: str) -> None:
        self.body = body

    def __enter__(self) -> "Answer":
        return self

    def __exit__(self, *_: object) -> None:
        return None

    def read(self) -> bytes:
        return self.body.encode()


def service(monkeypatch: pytest.MonkeyPatch, body: str | Exception) -> list[Request]:
    asked: list[Request] = []

    def urlopen(request: Request, timeout: float) -> Answer:
        asked.append(request)
        assert timeout == 2.0
        if isinstance(body, Exception):
            raise body
        return Answer(body)

    monkeypatch.setattr("urllib.request.urlopen", urlopen)
    return asked


def test_a_leaked_password_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    asked = service(monkeypatch, f"0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n{DIGEST[5:]}:42\r\n")
    with pytest.raises(ValidationError) as refused:
        LeakedPasswordValidator().validate(PASSWORD)
    assert refused.value.error_list[0].code == "password_leaked"

    # Only the first 5 characters of the hash leave; never the password or the rest of the hash.
    (request,) = asked
    assert request.full_url == f"https://api.pwnedpasswords.com/range/{DIGEST[:5]}"
    sent = request.full_url + str(request.header_items())
    assert PASSWORD not in sent
    assert DIGEST[5:] not in sent
    assert request.get_header("Add-padding") == "true"


def test_a_password_not_in_any_leak_passes(monkeypatch: pytest.MonkeyPatch) -> None:
    # A padding line has the same suffix shape but a count of 0: not a leak.
    service(monkeypatch, f"0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n{DIGEST[5:]}:0\r\n")
    LeakedPasswordValidator().validate(PASSWORD)


@pytest.mark.parametrize("failure", [URLError("down"), TimeoutError()])
def test_when_the_service_does_not_answer_the_password_passes(
    monkeypatch: pytest.MonkeyPatch, failure: Exception
) -> None:
    service(monkeypatch, failure)
    warned: list[str] = []
    monkeypatch.setattr("apps.accounts.passwords.log.warning", warned.append)
    LeakedPasswordValidator().validate(PASSWORD)
    assert warned == ["Leaked-password check skipped: the service did not answer"]


def test_the_check_is_one_of_the_shops_password_rules(monkeypatch: pytest.MonkeyPatch) -> None:
    service(monkeypatch, f"{DIGEST[5:]}:7\r\n")
    with pytest.raises(ValidationError) as refused:
        password_validation.validate_password(PASSWORD)
    assert [e.code for e in refused.value.error_list] == ["password_leaked"]
