"""Exchanges (1D.4): a new bill paid partly with items brought back from an earlier one.

They come through POST /sync/push like any bill. The new bill and the return are saved together,
or neither is.
"""

from typing import Any
from uuid import uuid4

import pytest

from apps.accounts.models import Membership, Role, User
from apps.core.testing import Browser
from apps.sales.models import Sale, SaleReturn
from apps.tenancy.context import tenant_context

from .test_push import bill, on_hand, owner, push, register_id, variants

pytestmark = pytest.mark.django_db


def sold(browser: Browser, shop: Any, variant_id: str, price: int) -> dict[str, Any]:
    """One piece sold for cash at `price`: the bill as GET /sales/{id} answers it."""
    sent = bill(
        variant_id,
        lines=[{"variantId": variant_id, "qty": 1, "unitPriceNpr": price, "discount": None}],
        payments=[{"method": "CASH", "amountNpr": price}],
        totals={"subtotalNpr": price, "discountNpr": 0, "vatNpr": 0, "totalNpr": price},
    )
    [result] = push(browser, shop, sent)
    body: dict[str, Any] = browser.get(f"/sales/{result['saleId']}").json()
    return body


def exchange(
    old: dict[str, Any], variant_id: str, price: int, payments: list[dict[str, Any]], **extra: Any
) -> dict[str, Any]:
    """The old bill's piece back, one piece of `variant_id` at `price` taken instead."""
    return bill(
        variant_id,
        seq=extra.pop("seq", 2),
        lines=[{"variantId": variant_id, "qty": 1, "unitPriceNpr": price, "discount": None}],
        payments=payments,
        totals={"subtotalNpr": price, "discountNpr": 0, "vatNpr": 0, "totalNpr": price},
        exchange={
            "saleId": old["id"],
            "lines": [{"saleLineId": old["lines"][0]["id"], "qty": 1, "damaged": False}],
            "refundMethod": extra.pop("refund_method", "CASH"),
        },
        **extra,
    )


def refunds(sale: dict[str, Any]) -> list[tuple[str, int]]:
    return sorted((r["method"], r["amountNpr"]) for r in sale["returns"][0]["refunds"])


def test_dearer_items_the_customer_pays_the_difference(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    old = sold(browser, femina, ids["L"], 1000)
    pay = [
        {"method": "EXCHANGE", "amountNpr": 1000},
        {"method": "CASH", "amountNpr": 1450, "tenderedNpr": 1500},
    ]
    [result] = push(browser, femina, exchange(old, ids["M"], 2450, pay))
    assert result["status"] == "saved", result

    new = browser.get(f"/sales/{result['saleId']}").json()
    assert new["totalNpr"] == 2450
    assert sorted((p["method"], p["amountNpr"]) for p in new["payments"]) == [
        ("CASH", 1450),
        ("EXCHANGE", 1000),
    ]
    old = browser.get(f"/sales/{old['id']}").json()
    assert old["returnedNpr"] == 1000
    assert refunds(old) == [("EXCHANGE", 1000)]
    # The L came back, the M went out.
    assert (on_hand(femina, ids["L"]), on_hand(femina, ids["M"])) == (1, 2)


def test_cheaper_items_the_shop_gives_the_difference_back(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    old = sold(browser, femina, ids["M"], 2450)
    pay = [{"method": "EXCHANGE", "amountNpr": 1000}]
    sent = exchange(old, ids["L"], 1000, pay, refund_method="QR_STATIC")
    [result] = push(browser, femina, sent)
    assert result["status"] == "saved", result
    old = browser.get(f"/sales/{old['id']}").json()
    assert refunds(old) == [("EXCHANGE", 1000), ("QR_STATIC", 1450)]
    # The new bill says what was given back, so a reprint shows it too.
    new = browser.get(f"/sales/{result['saleId']}").json()
    assert new["givenBack"] == [{"method": "QR_STATIC", "amountNpr": 1450}]
    assert old["givenBack"] == []

    # Sent again after a lost answer: nothing more is taken back.
    [again] = push(browser, femina, sent)
    assert again["status"] == "duplicate"
    with tenant_context(femina):
        assert SaleReturn.objects.for_tenant(femina).count() == 1


@pytest.mark.parametrize(
    ("pay", "code"),
    [
        (
            [{"method": "EXCHANGE", "amountNpr": 900}, {"method": "CASH", "amountNpr": 100}],
            "exchange_invalid",
        ),
        ([{"method": "CASH", "amountNpr": 1000}], "exchange_invalid"),
    ],
)
def test_the_returned_value_must_pay_exactly_its_part(
    shops: Any, pay: list[dict[str, Any]], code: str
) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    old = sold(browser, femina, ids["M"], 2450)
    [result] = push(browser, femina, exchange(old, ids["L"], 1000, pay))
    assert (result["status"], result["code"]) == ("refused", code)
    # Neither half was saved.
    with tenant_context(femina):
        assert Sale.objects.for_tenant(femina).count() == 1
        assert SaleReturn.objects.for_tenant(femina).count() == 0
    assert (on_hand(femina, ids["M"]), on_hand(femina, ids["L"])) == (2, 1)


def test_a_bill_changed_meanwhile_refuses_the_exchange(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    pay = [{"method": "EXCHANGE", "amountNpr": 1000}]

    returned = sold(browser, femina, ids["M"], 2450)
    first = exchange(returned, ids["L"], 1000, pay)
    assert push(browser, femina, first)[0]["status"] == "saved"
    second = exchange(returned, ids["L"], 1000, pay, seq=3)
    assert push(browser, femina, second)[0]["code"] == "exchange_bill_changed"

    cancelled = sold(browser, femina, ids["M"], 2450)
    browser.post(f"/sales/{cancelled['id']}/cancel", {"reason": "Wrong"})
    late = exchange(cancelled, ids["L"], 1000, pay, seq=9)
    assert push(browser, femina, late)[0]["code"] == "exchange_bill_changed"


def test_exchange_is_not_a_way_to_pay_an_ordinary_bill(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    sent = bill(ids["M"], payments=[{"method": "EXCHANGE", "amountNpr": 2450}])
    assert push(browser, femina, sent)[0]["code"] == "payments_mismatch"


def test_another_shops_bill_cannot_be_exchanged(shops: Any) -> None:
    femina, other = shops
    femina_bill = sold(owner(), femina, variants(owner())["M"], 2450)
    stranger = owner("other", "x@other.test")
    pay = [{"method": "EXCHANGE", "amountNpr": 1000}]
    sent = exchange(femina_bill, variants(stranger)["L"], 1000, pay)
    sent["billNo"] = "OTH-R1-8384-000002"
    result = stranger.post("/sync/push", {"registerId": register_id(other), "sales": [sent]})
    assert result.json()["results"][0]["code"] == "exchange_invalid", result.json()
    with tenant_context(femina):
        assert SaleReturn.objects.for_tenant(femina).count() == 0


def test_staff_who_may_sell_but_not_take_returns_cannot_exchange(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    old = sold(browser, femina, ids["M"], 2450)
    with tenant_context(femina):
        role = Role.objects.create(tenant=femina, name="Cashier", permissions=["sales.create"])
        user = User.objects.create_user("c@femina.test", "a-long-password", full_name="C")
        Membership.objects.create(tenant=femina, user=user, role=role)
    cashier = Browser()
    assert cashier.log_in(email="c@femina.test", password="a-long-password").status_code == 200
    pay = [{"method": "EXCHANGE", "amountNpr": 1000}]
    assert push(cashier, femina, exchange(old, ids["L"], 1000, pay))[0]["code"] == (
        "exchange_invalid"
    )


def test_cancelling_an_exchange_bill_gives_its_whole_total_back_as_money(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    old = sold(browser, femina, ids["L"], 1000)
    pay = [{"method": "EXCHANGE", "amountNpr": 1000}, {"method": "CASH", "amountNpr": 1450}]
    [result] = push(browser, femina, exchange(old, ids["M"], 2450, pay))
    path = f"/sales/{result['saleId']}/cancel"
    after = browser.post(path, {"reason": "Changed mind"}).json()
    assert after["refunds"] == [{"method": "CASH", "amountNpr": 2450}]


def test_money_is_never_given_back_as_exchange(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    old = sold(browser, femina, variants(browser)["M"], 2450)
    body = {
        "clientUuid": str(uuid4()),
        "lines": [{"saleLineId": old["lines"][0]["id"], "qty": 1, "damaged": False}],
        "refundMethod": "EXCHANGE",
    }
    assert browser.post(f"/sales/{old['id']}/returns", body).status_code == 400
