"""POST /sales/{id}/cancel: stock and money go back once, and the bill itself stays as it was."""

from typing import Any
from uuid import uuid4

import pytest

from apps.accounts.models import Membership, Role, User
from apps.audit.models import AuditLog
from apps.core.testing import Browser
from apps.inventory.models import StockMovement
from apps.tenancy.context import tenant_context

from .test_push import bill, on_hand, owner, push, variants

pytestmark = pytest.mark.django_db

SPLIT = [{"method": "CASH", "amountNpr": 450}, {"method": "QR_STATIC", "amountNpr": 2000}]


def sold(browser: Browser, shop: Any, **overrides: Any) -> tuple[str, str]:
    """A bill for one M kurta: (its path, the variant's id)."""
    m = variants(browser)["M"]
    [result] = push(browser, shop, bill(m, **overrides))
    return f"/sales/{result['saleId']}", m


def test_cancelling_brings_back_the_stock_and_the_money_and_keeps_the_bill(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    path, m = sold(browser, femina)
    before = browser.get(path).json()
    assert on_hand(femina, m) == 2

    response = browser.post(f"{path}/cancel", {"reason": " Wrong size "})
    assert response.status_code == 200, response.json()
    after = response.json()
    assert (after["status"], after["cancelReason"]) == ("CANCELLED", "Wrong size")
    assert after["cancelledAt"] and after["cancelledBy"]
    assert after["refunds"] == [{"method": "CASH", "amountNpr": 2450}]
    changed = {"status", "cancelledAt", "cancelledBy", "cancelReason", "refunds"}
    assert {k for k in after if after[k] != before[k]} == changed

    assert on_hand(femina, m) == 3
    with tenant_context(femina):
        back = StockMovement.objects.for_tenant(femina).get(kind="CANCEL_REVERSAL")
        assert (back.qty_delta, back.unit_cost_npr) == (1, 1500)
        # Dated when it was cancelled, not when it was sold.
        assert back.occurred_at.isoformat() != before["billedAt"]
        entry = AuditLog.objects.for_tenant(femina).get(action="sale.cancelled")
        assert entry.data == {
            "bill_no": "FEM-R1-8384-000001",
            "total_npr": 2450,
            "reason": "Wrong size",
        }


def test_cancelling_again_changes_nothing(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    path, m = sold(browser, femina)
    first = browser.post(f"{path}/cancel", {"reason": "Wrong size"}).json()
    again = browser.post(f"{path}/cancel", {"reason": "Other", "refundMethod": "QR_STATIC"})
    assert (again.status_code, again.json()) == (200, first)
    assert on_hand(femina, m) == 3


@pytest.mark.parametrize(
    ("method", "refunds"),
    [
        (None, {"CASH": 450, "QR_STATIC": 2000}),  # the way it was paid
        ("CASH", {"CASH": 2450}),
        ("QR_STATIC", {"QR_STATIC": 2450}),
    ],
)
def test_money_goes_back_as_paid_or_all_one_way(
    shops: Any, method: str | None, refunds: dict[str, int]
) -> None:
    femina, _ = shops
    browser = owner()
    path, _ = sold(browser, femina, payments=SPLIT)
    body = browser.post(f"{path}/cancel", {"reason": "Wrong size", "refundMethod": method}).json()
    assert {r["method"]: r["amountNpr"] for r in body["refunds"]} == refunds


def test_a_free_bill_has_nothing_to_give_back(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    path, _ = sold(
        browser,
        femina,
        billDiscount={"type": "percent", "value": 100},
        payments=[],
        totals={"subtotalNpr": 2450, "discountNpr": 2450, "vatNpr": 0, "totalNpr": 0},
    )
    response = browser.post(f"{path}/cancel", {"reason": "Wrong size", "refundMethod": "CASH"})
    assert (response.status_code, response.json()["refunds"]) == (200, [])


def test_a_reason_is_required(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    path, m = sold(browser, femina)
    for body in ({}, {"reason": "  "}):
        assert browser.post(f"{path}/cancel", body).status_code == 400
    assert on_hand(femina, m) == 2


def test_the_number_is_not_used_again_and_cancelled_bills_can_be_listed(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    path, m = sold(browser, femina)
    browser.post(f"{path}/cancel", {"reason": "Wrong size"})
    [result] = push(browser, femina, bill(m, 1))  # another device printed the same number
    assert result["billNo"] == "FEM-R1-8384-000002"
    for status, number in (("CANCELLED", "000001"), ("COMPLETED", "000002")):
        rows = browser.get(f"/sales?status={status}").json()["results"]
        assert [r["billNo"][-6:] for r in rows] == [number]


def test_another_shop_cannot_cancel_it(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    path, m = sold(browser, femina)
    stranger = owner("other", "x@other.test")
    assert stranger.post(f"{path}/cancel", {"reason": "Mine"}).status_code == 404
    assert browser.post(f"/sales/{uuid4()}/cancel", {"reason": "?"}).status_code == 404
    assert (browser.get(path).json()["status"], on_hand(femina, m)) == ("COMPLETED", 2)


def test_staff_who_may_sell_but_not_cancel_are_refused(shops: Any) -> None:
    femina, _ = shops
    path, _ = sold(owner(), femina)
    with tenant_context(femina):
        role = Role.objects.create(tenant=femina, name="Cashier", permissions=["sales.create"])
        user = User.objects.create_user("c@femina.test", "a-long-password", full_name="C")
        Membership.objects.create(tenant=femina, user=user, role=role)
    browser = Browser()
    assert browser.log_in(email="c@femina.test", password="a-long-password").status_code == 200
    assert browser.get(path).status_code == 200
    assert browser.post(f"{path}/cancel", {"reason": "x"}).status_code == 403
