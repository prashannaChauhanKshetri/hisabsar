"""Passwords found in known data leaks are refused (plan §10.2, ASVS 2.1.7, owner's answer Q22).

The check uses the Pwned Passwords range API with k-anonymity: only the first 5 characters of the
password's SHA-1 hash leave the server. The answer lists every leaked hash that starts with them,
padded with fake ones so its size says nothing, and the match is made here. The password and its
full hash never leave.

If the service does not answer within 2 seconds, the password is accepted: the minimum length and
Django's list of common passwords still apply. Setting a password never fails because an outside
service is down.
"""

import hashlib
import http.client
import logging
import urllib.request

from django.core.exceptions import ValidationError

RANGE_URL = "https://api.pwnedpasswords.com/range/{prefix}"

log = logging.getLogger(__name__)


class LeakedPasswordValidator:
    def __init__(self, timeout: float = 2.0) -> None:
        self.timeout = timeout

    def validate(self, password: str, user: object = None) -> None:
        digest = hashlib.sha1(password.encode(), usedforsecurity=False).hexdigest().upper()
        prefix, rest = digest[:5], digest[5:]
        request = urllib.request.Request(  # noqa: S310 (a fixed https address)
            RANGE_URL.format(prefix=prefix),
            headers={"Add-Padding": "true", "User-Agent": "Hisabsar"},
        )
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as answer:  # noqa: S310
                body = answer.read().decode()
        except (OSError, http.client.HTTPException, UnicodeDecodeError):
            log.warning("Leaked-password check skipped: the service did not answer")
            return
        for line in body.splitlines():
            suffix, _, count = line.strip().partition(":")
            # Padding lines have a count of 0: they are not leaks.
            if suffix == rest and count.isdigit() and int(count) > 0:
                raise ValidationError(
                    "This password has appeared in a data leak. Choose another one.",
                    code="password_leaked",
                )

    def get_help_text(self) -> str:
        return "Your password must not appear in known data leaks."
