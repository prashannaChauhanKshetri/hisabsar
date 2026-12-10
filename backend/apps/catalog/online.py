"""The online catalog's settings (Phase 4), kept in `Tenant.settings` like the bill settings.

The owner chooses which products are shown (`Product.show_online`), whether the page is on at all,
whether it shows prices or says "Ask for price" (Q32), the WhatsApp number customers write to (Q35,
the shop's phone when empty) and the shop's TikTok profile (Q34).
"""

import re
from dataclasses import dataclass
from typing import Literal
from urllib.parse import urlsplit

from apps.tenancy.models import Tenant

PriceDisplay = Literal["show", "ask"]
PRICE_DISPLAYS: tuple[PriceDisplay, ...] = ("show", "ask")

# tiktok.com and its short-link hosts (vm., vt.), always over https.
TIKTOK_HOSTS = re.compile(r"^((www|m|vm|vt)\.)?tiktok\.com$")
NEPALI_MOBILE = re.compile(r"^9\d{9}$")
PHONE_SEPARATORS = re.compile(r"[\s\-.()]")


@dataclass(frozen=True)
class CatalogSettings:
    on: bool  # the public page answers; off, it is a 404 (off until the owner turns it on)
    prices: PriceDisplay
    whatsapp: str  # ten digits, or "" for the shop's phone
    tiktok: str  # the shop's TikTok profile link, or ""


def catalog_settings(tenant: Tenant) -> CatalogSettings:
    raw = tenant.settings or {}
    prices = raw.get("catalog_prices", "show")
    whatsapp = raw.get("catalog_whatsapp", "")
    tiktok = raw.get("catalog_tiktok", "")
    return CatalogSettings(
        on=raw.get("catalog_on", False) is True,
        prices=prices if prices in PRICE_DISPLAYS else "show",
        whatsapp=whatsapp if isinstance(whatsapp, str) and NEPALI_MOBILE.match(whatsapp) else "",
        tiktok=tiktok if isinstance(tiktok, str) and is_tiktok_url(tiktok) else "",
    )


def is_tiktok_url(value: str) -> bool:
    """An https link on TikTok's own site: a profile, a video or a short link."""
    parts = urlsplit(value)
    return parts.scheme == "https" and bool(TIKTOK_HOSTS.match(parts.hostname or ""))


def whatsapp_number(raw: str) -> str | None:
    """A Nepali mobile number as ten digits (WhatsApp cannot reach a landline); None if not one."""
    digits = PHONE_SEPARATORS.sub("", raw.strip())
    for country in ("+977", "00977"):
        digits = digits.removeprefix(country)
    return digits if NEPALI_MOBILE.match(digits) else None
