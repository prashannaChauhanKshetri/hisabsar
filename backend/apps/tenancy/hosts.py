"""Which shop a request is for, from its host only (plan §6). Mirrors frontend/src/lib/tenant.ts."""

import re

# Parts of Hisabsar itself, never shop names. Keep in sync with the frontend's list.
RESERVED = frozenset({"app", "www", "api", "img", "admin", "staging"})
_SLUG = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")


def tenant_slug_from_host(host: str) -> str | None:
    """`femina.hisabsar.com` → "femina". None for the bare domain, reserved names and IPs."""
    hostname = host.split(":", 1)[0].lower()
    labels = hostname.split(".")
    is_local = labels[-1] == "localhost"
    if len(labels) < (2 if is_local else 3) or labels[-1].isdigit():
        return None
    slug = labels[0]
    return slug if _SLUG.match(slug) and slug not in RESERVED else None
