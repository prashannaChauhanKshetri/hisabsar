"""Bill maths against the cases the device must also pass (shared/bill-fixtures.json)."""

import json
from pathlib import Path
from typing import Any

import pytest

from apps.sales.pricing import (
    Discount,
    LineInput,
    PricingError,
    compute_bill,
    half_up,
    spread,
)

FIXTURES = json.loads(
    (Path(__file__).resolve().parents[4] / "shared" / "bill-fixtures.json").read_text()
)


def _discount(raw: dict[str, Any] | None) -> Discount | None:
    return Discount(raw["type"], raw["value"]) if raw else None


def _compute(case: dict[str, Any]) -> Any:
    return compute_bill(
        [
            LineInput(line["unitPriceNpr"], line["qty"], _discount(line["discount"]))
            for line in case["lines"]
        ],
        bill_discount=_discount(case["billDiscount"]),
        vat_mode=case["vatMode"],
        vat_rate_bp=case["vatRateBp"],
    )


@pytest.mark.parametrize("case", FIXTURES["cases"], ids=lambda c: c["name"])
def test_matches_the_shared_fixtures(case: dict[str, Any]) -> None:
    bill = _compute(case)
    expected = case["expected"]
    assert [
        {
            "grossNpr": line.gross_npr,
            "lineDiscountNpr": line.line_discount_npr,
            "billDiscountNpr": line.bill_discount_npr,
            "netNpr": line.net_npr,
            "vatNpr": line.vat_npr,
            "totalNpr": line.total_npr,
        }
        for line in bill.lines
    ] == expected["lines"]
    assert (bill.subtotal_npr, bill.discount_npr, bill.vat_npr, bill.total_npr) == (
        expected["subtotalNpr"],
        expected["discountNpr"],
        expected["vatNpr"],
        expected["totalNpr"],
    )


@pytest.mark.parametrize("case", FIXTURES["invalid"], ids=lambda c: c["name"])
def test_refuses_the_shared_invalid_cases(case: dict[str, Any]) -> None:
    with pytest.raises(PricingError) as error:
        _compute(case)
    assert error.value.code == case["error"]


def test_half_up() -> None:
    assert [half_up(n, 10) for n in (4, 5, 14, 15, 25)] == [0, 1, 1, 2, 3]


@pytest.mark.parametrize(
    ("amount", "weights"),
    [(100, [1000, 500, 250]), (7, [1, 1, 1]), (999, [3, 0, 7, 11]), (1, [0, 0, 5]), (0, [5, 5])],
)
def test_spread_always_adds_up_and_never_gives_to_an_empty_line(
    amount: int, weights: list[int]
) -> None:
    shares = spread(amount, weights)
    assert sum(shares) == amount
    assert all(s == 0 for s, w in zip(shares, weights, strict=True) if w == 0)


def test_totals_add_up_for_many_bills() -> None:
    """Whatever the inputs, the bill adds up exactly as printed (ADR 0009)."""
    for price in (1, 99, 1005, 2450):
        for qty in (1, 3):
            for pct in (0, 7, 33):
                for mode in ("none", "included", "added"):
                    bill = compute_bill(
                        [LineInput(price, qty, Discount("percent", pct)), LineInput(500, 1)],
                        bill_discount=Discount("npr", 17),
                        vat_mode=mode,
                        vat_rate_bp=1300,
                    )
                    assert bill.total_npr == sum(line.total_npr for line in bill.lines)
                    assert bill.subtotal_npr - bill.discount_npr == sum(
                        line.net_npr for line in bill.lines
                    )
