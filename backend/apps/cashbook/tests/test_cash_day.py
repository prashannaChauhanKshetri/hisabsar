"""Cash at the counter (1E.1): open the day, cash in/out and expenses, and what the drawer holds."""

from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

import pytest
from django.db import ProgrammingError, connection, transaction
from django.test.utils import CaptureQueriesContext

from apps.accounts.models import Membership, Role, User
from apps.core.testing import Browser
from apps.sales.tests.test_push import bill, owner, push, register_id, variants
from apps.tenancy.context import tenant_context

pytestmark = pytest.mark.django_db

NOW = datetime.now(UTC).isoformat()


def step(kind: str, day: str | None = None, amount: int = 0, note: str = "") -> dict[str, Any]:
    uuid = str(uuid4())
    return {
        "clientUuid": uuid,
        "kind": kind,
        "dayUuid": day or uuid,
        "amountNpr": amount,
        "note": note,
        "at": NOW,
    }


def send(browser: Browser, shop: Any, *steps: dict[str, Any]) -> list[dict[str, Any]]:
    response = browser.post("/cash/push", {"registerId": register_id(shop), "steps": list(steps)})
    assert response.status_code == 200, response.json()
    results: list[dict[str, Any]] = response.json()["results"]
    return results


def day(browser: Browser, shop: Any) -> dict[str, Any] | None:
    response = browser.get(f"/cash/day?registerId={register_id(shop)}")
    assert response.status_code == 200, response.json()
    found: dict[str, Any] | None = response.json()["day"]
    return found


def opened(browser: Browser, shop: Any, float_npr: int = 2000) -> str:
    opening = step("OPEN", amount=float_npr)
    assert send(browser, shop, opening)[0]["status"] == "saved"
    return str(opening["clientUuid"])


def test_no_day_until_one_is_opened(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    assert day(browser, femina) is None
    uuid = opened(browser, femina)
    today = day(browser, femina)
    assert today is not None
    assert (today["clientUuid"], today["status"], today["openedBy"]) == (
        uuid,
        "OPEN",
        "Sunita Thapa",
    )
    assert today["summary"]["expectedCashNpr"] == 2000


def test_the_drawer_holds_the_float_cash_bills_and_movements_less_refunds(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    uuid = opened(browser, femina)
    ids = variants(browser)
    [cash] = push(browser, femina, bill(ids["M"]))  # 2,450 in cash, 2,500 handed over
    qr = bill(ids["L"], seq=2, payments=[{"method": "QR_STATIC", "amountNpr": 2450}])
    push(browser, femina, qr)
    send(
        browser,
        femina,
        step("CASH_IN", uuid, 1000, "Change from the bank"),
        step("CASH_OUT", uuid, 500, "Taken home"),
        step("EXPENSE", uuid, 120, "Tea"),
    )
    browser.post(f"/sales/{cash['saleId']}/cancel", {"reason": "Wrong size"})

    summary = (day(browser, femina) or {})["summary"]
    assert summary == {
        "floatNpr": 2000,
        "cashSalesNpr": 2450,
        "qrSalesNpr": 2450,
        "cashRefundsNpr": 2450,
        "qrRefundsNpr": 0,
        "cashInNpr": 1000,
        "cashOutNpr": 500,
        "expensesNpr": 120,
        "creditSalesNpr": 0,
        "creditReceivedCashNpr": 0,
        "creditReceivedQrNpr": 0,
        "expectedCashNpr": 2000 + 2450 - 2450 + 1000 - 500 - 120,
        "qrNpr": 2450,
        "bills": 2,
        # The test bills say 3 December; they reached the server today.
        "lateBills": 2,
    }
    assert [m["kind"] for m in (day(browser, femina) or {})["movements"]] == [
        "CASH_IN",
        "CASH_OUT",
        "EXPENSE",
    ]


def test_sending_a_step_again_saves_it_once(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    opening = step("OPEN", amount=500)
    tea = step("EXPENSE", str(opening["clientUuid"]), 60, "Tea")
    assert [r["status"] for r in send(browser, femina, opening, tea)] == ["saved", "saved"]
    again = send(browser, femina, opening, tea)
    assert [r["status"] for r in again] == ["duplicate", "duplicate"]
    assert len((day(browser, femina) or {})["movements"]) == 1


def test_one_open_day_per_counter_and_steps_need_their_day(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    opened(browser, femina)
    second, lost = send(
        browser,
        femina,
        step("OPEN", amount=100),
        step("CASH_IN", str(uuid4()), 100, "To a day nobody opened"),
    )
    assert (second["code"], lost["code"]) == ("day_already_open", "day_not_found")


@pytest.mark.parametrize(
    "bad",
    [
        {"kind": "EXPENSE", "amountNpr": 0, "note": "Tea"},
        {"kind": "EXPENSE", "amountNpr": 50, "note": "  "},
        {"kind": "OPEN", "dayUuid": str(uuid4())},
        {"kind": "CASH_OUT", "amountNpr": -5, "note": "x"},
    ],
)
def test_steps_must_make_sense(shops: Any, bad: dict[str, Any]) -> None:
    femina, _ = shops
    body = {**step("OPEN"), **bad}
    response = owner().post("/cash/push", {"registerId": register_id(femina), "steps": [body]})
    assert response.status_code == 400


def test_another_shop_sees_nothing_and_cannot_use_this_counter(shops: Any) -> None:
    femina, other = shops
    opened(owner(), femina)
    stranger = owner("other", "x@other.test")
    assert stranger.get(f"/cash/day?registerId={register_id(femina)}").status_code == 400
    response = stranger.post(
        "/cash/push", {"registerId": register_id(femina), "steps": [step("OPEN")]}
    )
    assert response.status_code == 400
    assert day(stranger, other) is None


def test_someone_who_may_not_sell_cannot_touch_the_drawer(shops: Any) -> None:
    femina, _ = shops
    with tenant_context(femina):
        role = Role.objects.create(tenant=femina, name="Viewer", permissions=["catalog.view"])
        user = User.objects.create_user("v@femina.test", "a-long-password", full_name="V")
        Membership.objects.create(tenant=femina, user=user, role=role)
    browser = Browser()
    assert browser.log_in(email="v@femina.test", password="a-long-password").status_code == 200
    assert browser.get(f"/cash/day?registerId={register_id(femina)}").status_code == 403
    response = browser.post(
        "/cash/push", {"registerId": register_id(femina), "steps": [step("OPEN")]}
    )
    assert response.status_code == 403


def test_reading_the_day_does_not_grow_with_its_movements(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    uuid = opened(browser, femina)
    send(browser, femina, step("EXPENSE", uuid, 10, "Tea"))
    with CaptureQueriesContext(connection) as few:
        day(browser, femina)
    send(browser, femina, *[step("EXPENSE", uuid, 10, f"Tea {i}") for i in range(5)])
    with CaptureQueriesContext(connection) as many:
        day(browser, femina)
    assert len(many) == len(few)


def test_cash_movements_are_append_only_and_days_are_never_deleted(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    send(browser, femina, step("EXPENSE", opened(browser, femina), 10, "Tea"))
    for statement in [
        "UPDATE cashbook_cashmovement SET amount_npr = 1",
        "DELETE FROM cashbook_cashmovement",
        "DELETE FROM cashbook_cashsession",
    ]:
        with (
            pytest.raises(ProgrammingError, match="permission denied"),
            transaction.atomic(),
            connection.cursor() as cursor,
        ):
            cursor.execute("SET LOCAL ROLE hisabsar_app")
            cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(femina.id)])
            cursor.execute(statement)
