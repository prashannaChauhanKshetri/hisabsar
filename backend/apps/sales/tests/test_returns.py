"""POST /sales/{id}/returns: never more than was sold, and exactly what the customer paid."""

from typing import Any
from uuid import uuid4

import pytest

from apps.accounts.models import Membership, Role, User
from apps.core.testing import Browser
from apps.inventory.models import StockMovement
from apps.sales.pricing import share_of
from apps.tenancy.context import tenant_context

from .test_push import bill, on_hand, owner, push, variants

pytestmark = pytest.mark.django_db


def three_for_1000(browser: Browser, shop: Any) -> tuple[str, str, str]:
    """3 L at NPR 1,000, less 2,000: NPR 1,000 for 3 pieces. (path, variant id, line id)"""
    size_l = variants(browser)["L"]
    sent = bill(
        size_l,
        billDiscount={"type": "npr", "value": 2000},
        lines=[{"variantId": size_l, "qty": 3, "unitPriceNpr": 1000, "discount": None}],
        payments=[{"method": "CASH", "amountNpr": 1000}],
        totals={"subtotalNpr": 3000, "discountNpr": 2000, "vatNpr": 0, "totalNpr": 1000},
    )
    [result] = push(browser, shop, sent)
    path = f"/sales/{result['saleId']}"
    return path, size_l, browser.get(path).json()["lines"][0]["id"]


def give_back(
    browser: Browser, path: str, line_id: str, qty: int = 1, **overrides: Any
) -> dict[str, Any]:
    line = {"saleLineId": line_id, "qty": qty, "damaged": overrides.pop("damaged", False)}
    body = {"clientUuid": str(uuid4()), "lines": [line], "refundMethod": "CASH", **overrides}
    response = browser.post(f"{path}/returns", body)
    return {"http": response.status_code, **response.json()}


def test_pieces_returned_one_by_one_add_up_to_what_was_paid(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    path, size_l, line = three_for_1000(browser, femina)
    for _ in range(3):
        after = give_back(browser, path, line)
        assert after["http"] == 200, after
    assert [r["totalNpr"] for r in after["returns"]] == [333, 334, 333]
    assert [r["returnNo"][-7:] for r in after["returns"]] == ["R000001", "R000002", "R000003"]
    assert after["returns"][0]["refunds"] == [{"method": "CASH", "amountNpr": 333}]
    assert (after["returnedNpr"], after["lines"][0]["returnedQty"]) == (1000, 3)
    # The bill itself does not change.
    assert (after["status"], after["totalNpr"], after["refunds"]) == ("COMPLETED", 1000, [])
    assert on_hand(femina, size_l) == 1

    refused = give_back(browser, path, line)
    assert (refused["http"], refused["code"]) == (409, "return_too_many")


def test_damaged_items_do_not_go_back_into_stock(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    path, size_l, line = three_for_1000(browser, femina)
    after = give_back(browser, path, line, 2, damaged=True, refundMethod="QR_STATIC")
    assert after["returns"][0]["lines"] == [{"saleLineId": line, "qty": 2, "damaged": True}]
    assert after["returns"][0]["refunds"] == [{"method": "QR_STATIC", "amountNpr": 667}]
    assert on_hand(femina, size_l) == -2
    with tenant_context(femina):
        assert not StockMovement.objects.for_tenant(femina).filter(kind="RETURN").exists()


def test_sending_a_return_again_is_safe(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    path, size_l, line = three_for_1000(browser, femina)
    key = str(uuid4())
    first = give_back(browser, path, line, clientUuid=key)
    assert give_back(browser, path, line, clientUuid=key) == first
    assert on_hand(femina, size_l) == -1


def test_a_cancelled_bill_takes_no_returns_and_a_returned_one_cannot_be_cancelled(
    shops: Any,
) -> None:
    femina, _ = shops
    browser = owner()
    path, _, line = three_for_1000(browser, femina)
    give_back(browser, path, line)
    cancel = browser.post(f"{path}/cancel", {"reason": "Wrong size"})
    assert (cancel.status_code, cancel.json()["code"]) == (409, "bill_has_returns")

    m = browser.get("/products").json()["results"][0]["variants"]
    m_id = next(v["id"] for v in m if v["size"] == "M")
    [other] = push(browser, femina, bill(m_id, 2))
    path = f"/sales/{other['saleId']}"
    line = browser.get(path).json()["lines"][0]["id"]
    assert browser.post(f"{path}/cancel", {"reason": "Wrong size"}).status_code == 200
    refused = give_back(browser, path, line)
    assert (refused["http"], refused["code"]) == (409, "bill_cancelled")


def test_items_must_be_on_this_bill_once(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    path, _, line = three_for_1000(browser, femina)
    assert give_back(browser, path, str(uuid4()))["http"] == 400
    twice = [{"saleLineId": line, "qty": 2, "damaged": d} for d in (False, True)]
    assert give_back(browser, path, line, lines=twice)["http"] == 400


def test_another_shop_cannot_return_from_it(shops: Any) -> None:
    femina, _ = shops
    path, _, line = three_for_1000(owner(), femina)
    assert give_back(owner("other", "x@other.test"), path, line)["http"] == 404


def test_staff_who_may_sell_but_not_take_returns_are_refused(shops: Any) -> None:
    femina, _ = shops
    path, _, line = three_for_1000(owner(), femina)
    with tenant_context(femina):
        role = Role.objects.create(tenant=femina, name="Cashier", permissions=["sales.create"])
        user = User.objects.create_user("c@femina.test", "a-long-password", full_name="C")
        Membership.objects.create(tenant=femina, user=user, role=role)
    browser = Browser()
    assert browser.log_in(email="c@femina.test", password="a-long-password").status_code == 200
    assert give_back(browser, path, line)["http"] == 403


@pytest.mark.parametrize(("amount", "qty"), [(1000, 3), (1, 7), (0, 2), (2450, 4)])
def test_shares_add_up_in_any_steps(amount: int, qty: int) -> None:
    assert sum(share_of(amount, qty, i, 1) for i in range(qty)) == amount
    assert share_of(amount, qty, 0, 1) + share_of(amount, qty, 1, qty - 1) == amount
