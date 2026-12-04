"""Bill maths: from the lines, discounts and VAT setting to every amount on the bill.

The one place the server computes money on a bill. The device has the same rules in
`frontend/src/lib/bill-maths.ts`; both pass `shared/bill-fixtures.json`. Whole rupees only, and
every fraction is rounded per line, half up (ADR 0009).

Per line, in this order:
1. gross = unit price x qty
2. minus the line's own discount (rupees, or a percent of gross)
3. minus its share of the bill discount, spread over the lines in proportion to what is left of
   each, by the largest-remainder method so the shares add up to the bill discount exactly
4. VAT on what is left: none, included in it, or added on top
"""

from dataclasses import dataclass
from typing import Literal

VatMode = Literal["none", "included", "added"]
VAT_MODES: tuple[VatMode, ...] = ("none", "included", "added")
DiscountType = Literal["npr", "percent"]

BP = 10_000  # basis points in 100 %
MAX_VAT_RATE_BP = 5_000


class PricingError(ValueError):
    """The bill cannot be computed as given. `code` is stable (sent to the device)."""

    def __init__(self, code: Literal["invalid_discount", "invalid_sale"], message: str) -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class Discount:
    type: DiscountType
    value: int  # rupees, or a whole percent 0-100


@dataclass(frozen=True)
class LineInput:
    unit_price_npr: int
    qty: int
    discount: Discount | None = None


@dataclass(frozen=True)
class LineAmounts:
    gross_npr: int
    line_discount_npr: int
    bill_discount_npr: int
    net_npr: int  # after both discounts; VAT is computed on this
    vat_npr: int
    total_npr: int  # what the customer pays for this line


@dataclass(frozen=True)
class BillAmounts:
    lines: list[LineAmounts]
    subtotal_npr: int  # sum of gross
    discount_npr: int  # line discounts + bill discount
    vat_npr: int
    total_npr: int


def half_up(numerator: int, denominator: int) -> int:
    """numerator / denominator rounded half up, for numerator >= 0 and denominator > 0."""
    return (2 * numerator + denominator) // (2 * denominator)


def _discount_amount(discount: Discount | None, base: int) -> int:
    if discount is None:
        return 0
    if discount.value < 0:
        raise PricingError("invalid_discount", "A discount cannot be negative")
    if discount.type == "percent":
        if discount.value > 100:
            raise PricingError("invalid_discount", "A percent discount is at most 100")
        return half_up(base * discount.value, 100)
    if discount.value > base:
        raise PricingError("invalid_discount", "A discount cannot be more than the amount")
    return discount.value


def spread(amount: int, weights: list[int]) -> list[int]:
    """Split `amount` over `weights` in proportion, in whole rupees, adding up exactly.

    Each share is rounded down; the rupees left go one each to the largest remainders, ties to the
    larger weight, then to the earlier line. Integer arithmetic only.
    """
    total = sum(weights)
    if amount == 0 or total == 0:
        return [0] * len(weights)
    floors = [amount * w // total for w in weights]
    remainders = [amount * w % total for w in weights]
    left = amount - sum(floors)
    order = sorted(range(len(weights)), key=lambda i: (-remainders[i], -weights[i], i))
    for i in order[:left]:
        floors[i] += 1
    return floors


def share_of(amount: int, qty: int, before: int, count: int) -> int:
    """The part of a line's `amount` for `count` of its `qty` pieces, after `before` came back.

    Counted from the running total, so returning every piece, in any steps, adds up to `amount`.
    """
    return half_up(amount * (before + count), qty) - half_up(amount * before, qty)


def _vat(net: int, mode: VatMode, rate_bp: int) -> int:
    if mode == "none" or net == 0:
        return 0
    if mode == "included":
        return half_up(net * rate_bp, BP + rate_bp)
    return half_up(net * rate_bp, BP)


def compute_bill(
    lines: list[LineInput],
    *,
    bill_discount: Discount | None,
    vat_mode: VatMode,
    vat_rate_bp: int,
) -> BillAmounts:
    if not lines:
        raise PricingError("invalid_sale", "A bill needs at least one line")
    if vat_mode not in VAT_MODES or not 0 <= vat_rate_bp <= MAX_VAT_RATE_BP:
        raise PricingError("invalid_sale", "Unknown VAT setting")
    if any(line.qty < 1 or line.unit_price_npr < 0 for line in lines):
        raise PricingError("invalid_sale", "Quantities are at least 1 and prices at least 0")

    gross = [line.unit_price_npr * line.qty for line in lines]
    line_discounts = [
        _discount_amount(line.discount, g) for line, g in zip(lines, gross, strict=True)
    ]
    after_line = [g - d for g, d in zip(gross, line_discounts, strict=True)]
    bill_total_discount = _discount_amount(bill_discount, sum(after_line))
    shares = spread(bill_total_discount, after_line)

    amounts: list[LineAmounts] = []
    for g, line_discount, left, share in zip(
        gross, line_discounts, after_line, shares, strict=True
    ):
        net = left - share
        vat = _vat(net, vat_mode, vat_rate_bp)
        total = net + vat if vat_mode == "added" else net
        amounts.append(LineAmounts(g, line_discount, share, net, vat, total))

    return BillAmounts(
        lines=amounts,
        subtotal_npr=sum(gross),
        discount_npr=sum(line_discounts) + bill_total_discount,
        vat_npr=sum(a.vat_npr for a in amounts),
        total_npr=sum(a.total_npr for a in amounts),
    )
