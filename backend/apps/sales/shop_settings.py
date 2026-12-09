"""The shop's sales settings, kept in `Tenant.settings` (plan §7.2), edited in Settings → Shop.

Defaults are what Femina starts with (A7, A13): no VAT, and a bill prefix from the shop's address.
Supplier VAT is left out of cost prices unless the owner turns it on (2C, Q5). Credit is overdue
after 30 days unless the owner changes it (2D, Q13).
"""

import re
from dataclasses import dataclass

from apps.tenancy.models import Tenant

from .pricing import MAX_VAT_RATE_BP, VAT_MODES, VatMode

BILL_PREFIX = re.compile(r"^[A-Z0-9]{2,6}$")
DEFAULT_VAT_RATE_BP = 1300  # 13 %, Nepal's standard rate; the owner can change it
BILL_FOOTER_MAX = 200
DEFAULT_OVERDUE_DAYS = 30
MAX_OVERDUE_DAYS = 365


@dataclass(frozen=True)
class ShopSettings:
    vat_mode: VatMode
    vat_rate_bp: int
    bill_prefix: str  # "FEM" in FEM-R1-8384-000001; fixed once the first bill exists (S2)
    bill_footer: str  # printed under the totals, e.g. a thank-you line
    purchase_vat_in_cost: bool  # count supplier VAT in an item's cost price (Q5)
    credit_overdue_days: int  # credit older than this is overdue (Q13)


def default_bill_prefix(slug: str) -> str:
    letters = re.sub(r"[^a-z0-9]", "", slug).upper()
    return (letters[:3] or "BIL").ljust(2, "0")


def shop_settings(tenant: Tenant) -> ShopSettings:
    raw = tenant.settings or {}
    mode = raw.get("vat_mode", "none")
    rate = raw.get("vat_rate_bp", DEFAULT_VAT_RATE_BP)
    prefix = raw.get("bill_prefix", "")
    footer = raw.get("bill_footer", "")
    vat_in_cost = raw.get("purchase_vat_in_cost", False)
    overdue = raw.get("credit_overdue_days", DEFAULT_OVERDUE_DAYS)
    return ShopSettings(
        vat_mode=mode if mode in VAT_MODES else "none",
        vat_rate_bp=rate if isinstance(rate, int) and 0 <= rate <= MAX_VAT_RATE_BP else 0,
        bill_prefix=prefix if BILL_PREFIX.match(prefix) else default_bill_prefix(tenant.slug),
        bill_footer=footer[:BILL_FOOTER_MAX] if isinstance(footer, str) else "",
        purchase_vat_in_cost=vat_in_cost is True,
        credit_overdue_days=(
            overdue
            if isinstance(overdue, int) and 1 <= overdue <= MAX_OVERDUE_DAYS
            else DEFAULT_OVERDUE_DAYS
        ),
    )
