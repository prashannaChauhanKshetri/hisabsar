"""Customers and credit (2D): credit bills, returns, cancels, payments, Day close, the counter."""

from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

import pytest
from django.db import ProgrammingError, connection, transaction
from django.test.utils import CaptureQueriesContext

from apps.cashbook.tests.test_cash_day import day, opened
from apps.cashbook.tests.test_day_close import close, count
from apps.core.testing import Browser
from apps.inventory.tests.test_stock_api import staff
from apps.parties.models import CustomerLedgerEntry
from apps.sales import selectors as sales_selectors
from apps.sales.tests.test_push import bill, owner, push, register_id, variants
from apps.tenancy.context import tenant_context

pytestmark = pytest.mark.django_db

NOW = datetime.now(UTC).isoformat()


def customer(browser: Browser, name: str = "Sita Sharma", phone: str = "9858021234") -> Any:
    response = browser.post("/customers", {"name": name, "phone": phone})
    assert response.status_code == 201, response.json()
    return response.json()


def on_credit(variant_id: str, customer_id: str, seq: int = 1, cash: int = 0) -> dict[str, Any]:
    """One M kurta, NPR 2,450: `cash` paid now, the rest on credit."""
    payments = [{"method": "CREDIT", "amountNpr": 2450 - cash}]
    if cash:
        payments.insert(0, {"method": "CASH", "amountNpr": cash})
    return bill(variant_id, seq, payments=payments, customerId=customer_id)


def owed(browser: Browser, customer_id: str) -> int:
    balance: int = browser.get(f"/customers/{customer_id}").json()["balanceNpr"]
    return balance


def statement(browser: Browser, customer_id: str) -> list[tuple[str, int, int]]:
    rows = browser.get(f"/customers/{customer_id}/ledger").json()["results"]
    return [(r["kind"], r["amountNpr"], r["balanceAfterNpr"]) for r in reversed(rows)]


def receive(
    browser: Browser, shop: Any, customer_id: str, amount: int, method: str = "CASH", **extra: Any
) -> Any:
    body = {
        "clientUuid": str(uuid4()),
        "amountNpr": amount,
        "method": method,
        "registerId": register_id(shop),
        "receivedAt": NOW,
        **extra,
    }
    return browser.post(f"/customers/{customer_id}/payments", body)


def test_customers_are_found_by_name_or_phone_and_a_phone_is_one_persons(shops: Any) -> None:
    browser = owner()
    sita = customer(browser, phone="+977 985-8021234")
    assert (sita["phone"], sita["balanceNpr"], sita["overdueNpr"]) == ("9858021234", 0, 0)
    taken = browser.post("/customers", {"name": "Gita", "phone": "9858021234"}).json()
    assert (taken["code"], taken["title"]) == ("phone_taken", "This phone number is Sita Sharma's")
    bad = browser.post("/customers", {"name": "Gita", "phone": "12"}).json()
    assert bad["code"] == "phone_invalid"
    customer(browser, "Gita Thapa", "9812345678")
    assert [c["name"] for c in browser.get("/customers?search=8021").json()["results"]] == [
        "Sita Sharma"
    ]
    assert [c["name"] for c in browser.get("/customers?search=gita").json()["results"]] == [
        "Gita Thapa"
    ]
    changed = browser.patch(f"/customers/{sita['id']}", {"address": "Dhamboji", "isActive": False})
    assert (changed.json()["address"], changed.json()["isActive"]) == ("Dhamboji", False)


def test_a_bill_on_credit_is_owed_and_part_paid_bills_owe_only_the_rest(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    m = variants(browser)["M"]
    sita = customer(browser)
    [first, second] = push(
        browser, femina, on_credit(m, sita["id"]), on_credit(m, sita["id"], 2, cash=1000)
    )
    assert (first["status"], second["status"]) == ("saved", "saved")
    assert owed(browser, sita["id"]) == 2450 + 1450
    assert statement(browser, sita["id"]) == [("CREDIT", 2450, 2450), ("CREDIT", 1450, 3900)]
    bills = browser.get(f"/customers/{sita['id']}/bills").json()["results"]
    assert sorted(b["creditNpr"] for b in bills) == [1450, 2450]
    listed = browser.get("/sales").json()["results"]
    assert {b["customerName"] for b in listed} == {"Sita Sharma"}
    detail = browser.get(f"/sales/{first['saleId']}").json()
    assert (detail["customerName"], detail["customerPhone"]) == ("Sita Sharma", "9858021234")


def test_credit_needs_a_known_customer_and_the_right_to_give_it(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    m = variants(browser)["M"]
    no_one = bill(m, payments=[{"method": "CREDIT", "amountNpr": 2450}])
    stranger = on_credit(m, str(uuid4()), 2)
    results = push(browser, femina, no_one, stranger)
    assert [r["code"] for r in results] == ["credit_needs_customer", "unknown_customer"]

    seller = staff(femina, "s@femina.test", ["sales.create", "catalog.view"])
    sita = customer(browser)
    [refused] = push(seller, femina, on_credit(m, sita["id"], 3))
    assert refused["code"] == "credit_not_allowed"


def test_a_customer_made_offline_is_pushed_with_its_bill_and_a_known_phone_joins_them(
    shops: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(sales_selectors, "PULL_LAG", timedelta(0))  # read what was just written
    femina, _ = shops
    browser = owner()
    m = variants(browser)["M"]
    sita = customer(browser)
    new_id, same_phone_id = str(uuid4()), str(uuid4())
    body = {
        "registerId": register_id(femina),
        "customers": [
            {"id": new_id, "name": "Maya Gurung", "phone": "9811111111"},
            {"id": same_phone_id, "name": "Sita S.", "phone": "985-8021234"},
        ],
        "sales": [on_credit(m, new_id), on_credit(m, same_phone_id, 2)],
    }
    answer = browser.post("/sync/push", body).json()
    assert [(c["status"], c["customerId"]) for c in answer["customers"]] == [
        ("saved", new_id),
        ("saved", sita["id"]),
    ]
    assert [r["status"] for r in answer["results"]] == ["saved", "saved"]
    assert (owed(browser, new_id), owed(browser, sita["id"])) == (2450, 2450)
    again = browser.post("/sync/push", {**body, "sales": []}).json()
    assert [c["status"] for c in again["customers"]] == ["duplicate", "duplicate"]

    pulled = browser.get(f"/sync/pull?register={register_id(femina)}").json()
    assert {(c["name"], c["balanceNpr"]) for c in pulled["customers"]} == {
        ("Maya Gurung", 2450),
        ("Sita Sharma", 2450),
    }


def test_a_return_comes_off_what_is_owed_first_and_never_below_zero(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    m = variants(browser)["M"]
    sita = customer(browser)
    [sale] = push(browser, femina, on_credit(m, sita["id"], cash=1000))  # 1,450 on credit
    path = f"/sales/{sale['saleId']}"
    line = browser.get(path).json()["lines"][0]["id"]
    assert receive(browser, femina, sita["id"], 1000).status_code == 200  # owes 450

    body = {
        "clientUuid": str(uuid4()),
        "lines": [{"saleLineId": line, "qty": 1, "damaged": False}],
        "refundMethod": "CASH",
    }
    after = browser.post(f"{path}/returns", body).json()
    # 450 comes off what she owes (all of it); the other 2,000 she had paid goes back in cash.
    assert sorted((r["method"], r["amountNpr"]) for r in after["returns"][0]["refunds"]) == [
        ("CASH", 2000),
        ("CREDIT", 450),
    ]
    assert owed(browser, sita["id"]) == 0
    assert statement(browser, sita["id"])[-1] == ("RETURN", -450, 0)


def test_cancelling_a_credit_bill_takes_it_off_even_into_paid_ahead(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    m = variants(browser)["M"]
    sita = customer(browser)
    [sale] = push(browser, femina, on_credit(m, sita["id"], cash=450))  # 2,000 on credit
    assert receive(browser, femina, sita["id"], 2000).status_code == 200  # settled
    cancelled = browser.post(
        f"/sales/{sale['saleId']}/cancel", {"reason": "Wrong size", "refundMethod": "QR_STATIC"}
    ).json()
    assert sorted((r["method"], r["amountNpr"]) for r in cancelled["refunds"]) == [
        ("CREDIT", 2000),
        ("QR_STATIC", 450),
    ]
    assert owed(browser, sita["id"]) == -2000  # paid ahead
    assert statement(browser, sita["id"])[-1] == ("BILL_CANCELLED", -2000, -2000)


def test_an_exchange_from_a_credit_bill_is_refused(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    m = variants(browser)["M"]
    sita = customer(browser)
    [sale] = push(browser, femina, on_credit(m, sita["id"]))
    line = browser.get(f"/sales/{sale['saleId']}").json()["lines"][0]["id"]
    swap = bill(
        m,
        2,
        payments=[{"method": "EXCHANGE", "amountNpr": 2450}],
        exchange={
            "saleId": sale["saleId"],
            "lines": [{"saleLineId": line, "qty": 1, "damaged": False}],
            "refundMethod": "CASH",
        },
    )
    assert push(browser, femina, swap)[0]["code"] == "exchange_credit_bill"


def test_payments_never_more_than_owed_cash_needs_a_counter_and_retries_count_once(
    shops: Any,
) -> None:
    femina, _ = shops
    browser = owner()
    sita = customer(browser)
    push(browser, femina, on_credit(variants(browser)["M"], sita["id"]))
    too_much = receive(browser, femina, sita["id"], 2451)
    assert (too_much.status_code, too_much.json()["code"]) == (409, "more_than_owed")
    no_counter = receive(browser, femina, sita["id"], 100, registerId=None)
    assert no_counter.json()["code"] == "counter_needed"
    assert receive(browser, femina, sita["id"], 100, "BANK", registerId=None).status_code == 200

    body = {
        "clientUuid": str(uuid4()),
        "amountNpr": 500,
        "method": "CASH",
        "registerId": register_id(femina),
        "receivedAt": NOW,
        "note": "Paid at the shop",
    }
    for _ in range(2):
        assert browser.post(f"/customers/{sita['id']}/payments", body).status_code == 200
    assert owed(browser, sita["id"]) == 2450 - 100 - 500
    rows = browser.get(f"/customers/{sita['id']}/ledger").json()["results"]
    assert rows[0]["note"] == "Paid at the shop"


def test_day_close_expects_cash_received_and_a_reversal_only_while_the_day_is_open(
    shops: Any,
) -> None:
    femina, _ = shops
    browser = owner()
    sita = customer(browser)
    opened(browser, femina)  # float 2,000
    push(browser, femina, on_credit(variants(browser)["M"], sita["id"]))
    cash = receive(browser, femina, sita["id"], 1000)
    receive(browser, femina, sita["id"], 300, "QR")
    summary = (day(browser, femina) or {})["summary"]
    assert (summary["creditSalesNpr"], summary["creditReceivedCashNpr"]) == (2450, 1000)
    assert (summary["expectedCashNpr"], summary["qrNpr"]) == (3000, 300)

    rows = browser.get(f"/customers/{sita['id']}/ledger").json()["results"]
    cash_payment = next(r["paymentId"] for r in rows if r["method"] == "CASH")
    reverse = f"/customers/{sita['id']}/payments/{cash_payment}/reverse"
    assert browser.post(reverse, {"reason": "Typed twice"}).status_code == 200
    assert (day(browser, femina) or {})["summary"]["expectedCashNpr"] == 2000
    assert owed(browser, sita["id"]) == 2450 - 300
    assert statement(browser, sita["id"])[-1] == ("PAYMENT_REVERSED", 1000, 2150)
    assert cash.status_code == 200

    # A closed day never changes: a later reversal shows on the statement only.
    second = receive(browser, femina, sita["id"], 150)
    assert second.status_code == 200
    closed = close(
        browser,
        femina,
        count({1000: 2}, coinsNpr=150, expectedCashNpr=2150, qrNpr=300, qrMerchantNpr=300),
    )
    assert closed["http"] == 200, closed
    rows = browser.get(f"/customers/{sita['id']}/ledger").json()["results"]
    later = rows[0]["paymentId"]
    browser.post(f"/customers/{sita['id']}/payments/{later}/reverse", {"reason": "Bounced"})
    kept = browser.get(f"/cash/days/{closed['id']}").json()["summary"]
    assert kept["creditReceivedCashNpr"] == 150


def test_overdue_is_what_is_owed_beyond_the_credit_of_the_last_30_days(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    m = variants(browser)["M"]
    sita = customer(browser)
    push(browser, femina, on_credit(m, sita["id"]), on_credit(m, sita["id"], 2))  # 4,900
    with tenant_context(femina):
        old = CustomerLedgerEntry.objects.for_tenant(femina).order_by("id").first()
        assert old is not None
        with connection.cursor() as cursor:  # the first bill was 40 days ago
            cursor.execute(
                "UPDATE parties_customerledgerentry SET created_at = %s WHERE id = %s",
                [datetime.now(UTC) - timedelta(days=40), old.pk],
            )
    assert browser.get(f"/customers/{sita['id']}").json()["overdueNpr"] == 2450
    receive(browser, femina, sita["id"], 2000)  # the oldest credit is cleared first
    assert browser.get(f"/customers/{sita['id']}").json()["overdueNpr"] == 450
    shown = browser.get("/customers?show=overdue").json()["results"]
    assert [c["name"] for c in shown] == ["Sita Sharma"]
    browser.patch("/shop", {"creditOverdueDays": 60})
    assert browser.get(f"/customers/{sita['id']}").json()["overdueNpr"] == 0


def test_another_shop_sees_none_of_this(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    sita = customer(browser)
    stranger = owner("other", "x@other.test")
    assert stranger.get("/customers").json()["count"] == 0
    assert stranger.get(f"/customers/{sita['id']}").status_code == 404
    assert stranger.get(f"/customers/{sita['id']}/ledger").status_code == 404
    assert stranger.patch(f"/customers/{sita['id']}", {"name": "X"}).status_code == 404
    assert receive(stranger, femina, sita["id"], 1).status_code == 404


def test_each_action_needs_its_permission(shops: Any) -> None:
    femina, _ = shops
    sita = customer(owner())
    viewer = staff(femina, "v@femina.test", ["ledgers.view"])
    assert viewer.get("/customers").status_code == 200
    assert viewer.post("/customers", {"name": "A", "phone": "9800000001"}).status_code == 403
    assert viewer.patch(f"/customers/{sita['id']}", {"name": "A"}).status_code == 403
    assert receive(viewer, femina, sita["id"], 1).status_code == 403
    seller = staff(femina, "s@femina.test", ["sales.create"])
    assert seller.get("/customers").status_code == 403


def test_lists_and_statements_do_not_grow_queries_with_rows(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    m = variants(browser)["M"]
    sita = customer(browser)
    push(browser, femina, on_credit(m, sita["id"]))
    paths = ["/customers", f"/customers/{sita['id']}/ledger", f"/customers/{sita['id']}/bills"]
    few = {}
    for path in paths:
        with CaptureQueriesContext(connection) as queries:
            browser.get(path)
        few[path] = len(queries)
    for i in range(4):
        customer(browser, f"C{i}", f"98000000{i:02d}")
        push(browser, femina, on_credit(m, sita["id"], i + 2))
        receive(browser, femina, sita["id"], 10)
    for path in paths:
        with CaptureQueriesContext(connection) as queries:
            browser.get(path)
        assert len(queries) == few[path], f"N+1 on {path}"


def test_the_ledger_and_payments_are_append_only_for_the_app(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    sita = customer(browser)
    push(browser, femina, on_credit(variants(browser)["M"], sita["id"]))
    receive(browser, femina, sita["id"], 100)
    for statement_sql in [
        "UPDATE parties_customerledgerentry SET amount_npr = 1",
        "DELETE FROM parties_customerledgerentry",
        "UPDATE parties_customerpayment SET amount_npr = 1",
        "DELETE FROM parties_customerpayment",
        "DELETE FROM parties_customer",
    ]:
        with (
            pytest.raises(ProgrammingError, match="permission denied"),
            transaction.atomic(),
            connection.cursor() as cursor,
        ):
            cursor.execute("SET LOCAL ROLE hisabsar_app")
            cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(femina.id)])
            cursor.execute(statement_sql)
