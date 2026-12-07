"""Closing the day (1E.2): count the drawer, compare QR, give reasons, and the day never changes."""

from typing import Any
from uuid import uuid4

import pytest
from django.db import IntegrityError, connection, transaction
from django.test.utils import CaptureQueriesContext

from apps.accounts.models import Membership, Role, User
from apps.audit.models import AuditLog
from apps.core.testing import Browser
from apps.sales.tests.test_push import bill, owner, push, register_id, variants
from apps.tenancy.context import tenant_context

from .test_cash_day import day, opened, send, step

pytestmark = pytest.mark.django_db

NOTES = (1000, 500, 100, 50, 20, 10, 5)


def count(notes: dict[int, int] | None = None, **overrides: Any) -> dict[str, Any]:
    """The count of a drawer that holds exactly the float, NPR 2,000, and took no QR."""
    notes = notes if notes is not None else {1000: 2}
    return {
        "notes": [{"noteNpr": v, "count": notes.get(v, 0)} for v in NOTES],
        "coinsNpr": 0,
        "qrMerchantNpr": 0,
        "expectedCashNpr": 2000,
        "qrNpr": 0,
        **overrides,
    }


def close(browser: Browser, shop: Any, body: dict[str, Any]) -> dict[str, Any]:
    today = day(browser, shop)
    assert today is not None
    response = browser.post(f"/cash/days/{today['id']}/close", body)
    return {"http": response.status_code, "id": today["id"], **response.json()}


def test_a_drawer_that_matches_closes_and_the_count_is_kept(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    opened(browser, femina)
    push(browser, femina, bill(variants(browser)["M"]))  # NPR 2,450 in cash
    body = count({1000: 4, 100: 4, 50: 1}, coinsNpr=0, expectedCashNpr=4450)
    closed = close(browser, femina, body)
    assert closed["http"] == 200, closed
    assert closed["status"] == "CLOSED"
    closing = closed["closing"]
    assert closing["notes"][:3] == [
        {"noteNpr": 1000, "count": 4},
        {"noteNpr": 500, "count": 0},
        {"noteNpr": 100, "count": 4},
    ]
    assert (closing["countedCashNpr"], closing["expectedCashNpr"]) == (4450, 4450)
    assert (closing["qrNpr"], closing["qrMerchantNpr"], closing["cashReason"]) == (0, 0, "")
    assert closing["closedBy"] == "Sunita Thapa"
    assert closed["registerCode"] == "R1"
    assert day(browser, femina) is None  # nothing open now
    with tenant_context(femina):
        entry = AuditLog.objects.for_tenant(femina).get(action="cash.day_closed")
        assert entry.data["counted_cash_npr"] == 4450


def test_any_difference_needs_a_reason(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    opened(browser, femina)
    short = count({1000: 1, 500: 1, 100: 4, 50: 1, 20: 2}, coinsNpr=5)  # NPR 1,995: 5 short
    refused = close(browser, femina, short)
    assert (refused["http"], refused["code"]) == (400, "reason_required")
    qr = count(qrMerchantNpr=300)
    assert close(browser, femina, qr)["code"] == "reason_required"

    explained = {**short, "cashReason": " Gave change from the drawer ", "qrMerchantNpr": 300}
    explained["qrReason"] = "Customer paid by QR twice"
    closing = close(browser, femina, explained)["closing"]
    assert (closing["countedCashNpr"], closing["cashReason"]) == (
        1995,
        "Gave change from the drawer",
    )
    assert closing["qrReason"] == "Customer paid by QR twice"


def test_bills_that_arrive_while_counting_must_be_seen_first(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    opened(browser, femina)
    push(browser, femina, bill(variants(browser)["M"]))
    stale = close(browser, femina, count())  # counted as if the bill had not come
    assert (stale["http"], stale["code"]) == (409, "day_changed")
    assert (day(browser, femina) or {})["status"] == "OPEN"


def test_closing_again_changes_nothing_and_the_day_takes_no_more_cash(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    uuid = opened(browser, femina)
    first = close(browser, femina, count())
    again = browser.post(
        f"/cash/days/{first['id']}/close", count({1000: 9}, cashReason="Recounted")
    )
    assert again.status_code == 200
    assert again.json()["closing"] == first["closing"]
    [late] = send(browser, femina, step("EXPENSE", uuid, 50, "Tea"))
    assert late["code"] == "day_closed"


def test_bills_after_the_close_count_in_the_next_day_and_the_closed_day_stays(
    shops: Any,
) -> None:
    femina, _ = shops
    browser = owner()
    opened(browser, femina)
    closed = close(browser, femina, count())
    push(browser, femina, bill(variants(browser)["M"]))  # made before opening, arrived after close
    opened(browser, femina, 1000)
    today = day(browser, femina) or {}
    assert (today["summary"]["cashSalesNpr"], today["summary"]["lateBills"]) == (2450, 1)
    before = browser.get(f"/cash/days/{closed['id']}").json()
    assert before["summary"] == closed["summary"]
    assert before["summary"]["cashSalesNpr"] == 0


def test_earlier_days_newest_first_without_a_query_per_day(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    for _ in range(2):
        opened(browser, femina)
        close(browser, femina, count())
    path = f"/cash/days?registerId={register_id(femina)}"
    browser.get(path)
    with CaptureQueriesContext(connection) as few:
        page = browser.get(path).json()
    for _ in range(3):
        opened(browser, femina)
        close(browser, femina, count())
    browser.get(path)
    with CaptureQueriesContext(connection) as many:
        more = browser.get(path).json()
    assert len(many) == len(few)
    assert len(page["results"]) == 2
    rows = more["results"]
    assert len(rows) == 5
    assert rows[0]["closedAt"] > rows[1]["closedAt"]
    assert {k: rows[0][k] for k in ("registerCode", "countedCashNpr", "closedBy")} == {
        "registerCode": "R1",
        "countedCashNpr": 2000,
        "closedBy": "Sunita Thapa",
    }


@pytest.mark.parametrize(
    "notes",
    [
        [{"noteNpr": v, "count": 0} for v in NOTES[:-1]],  # the 5s are missing
        [{"noteNpr": v, "count": 0} for v in (*NOTES[:-1], 1000)],  # 1000 twice
        [{"noteNpr": v, "count": 0} for v in (*NOTES[:-1], 2)],  # no such note
        [{"noteNpr": v, "count": -1 if v == 5 else 0} for v in NOTES],
    ],
)
def test_every_note_is_counted_once(shops: Any, notes: list[dict[str, int]]) -> None:
    femina, _ = shops
    browser = owner()
    opened(browser, femina)
    assert close(browser, femina, {**count(), "notes": notes})["http"] == 400


def test_another_shop_cannot_see_or_close_the_day(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    opened(browser, femina)
    day_id = (day(browser, femina) or {})["id"]
    stranger = owner("other", "x@other.test")
    assert stranger.get(f"/cash/days/{day_id}").status_code == 404
    assert stranger.post(f"/cash/days/{day_id}/close", count()).status_code == 404
    assert browser.post(f"/cash/days/{uuid4()}/close", count()).status_code == 404
    close(browser, femina, count())
    assert stranger.get("/cash/days").json()["results"] == []


def test_staff_who_may_sell_but_not_close_are_refused(shops: Any) -> None:
    femina, _ = shops
    opened(owner(), femina)
    with tenant_context(femina):
        role = Role.objects.create(tenant=femina, name="Cashier", permissions=["sales.create"])
        user = User.objects.create_user("c@femina.test", "a-long-password", full_name="C")
        Membership.objects.create(tenant=femina, user=user, role=role)
    browser = Browser()
    assert browser.log_in(email="c@femina.test", password="a-long-password").status_code == 200
    assert browser.get("/cash/days").status_code == 200
    assert close(browser, femina, count())["http"] == 403


@pytest.mark.parametrize(
    ("closing", "statement"),
    [
        (True, "UPDATE cashbook_cashsession SET counted_cash_npr = 1"),
        (True, "UPDATE cashbook_cashsession SET cash_reason = 'Changed later'"),
        (False, "UPDATE cashbook_cashsession SET opening_float_npr = 1"),
    ],
)
def test_a_closed_day_never_changes_nor_an_open_days_float(
    shops: Any, closing: bool, statement: str
) -> None:
    femina, _ = shops
    browser = owner()
    opened(browser, femina)
    if closing:
        close(browser, femina, count())
    with (
        pytest.raises(IntegrityError, match="cannot be changed"),
        transaction.atomic(),
        connection.cursor() as cursor,
    ):
        cursor.execute("SET LOCAL ROLE hisabsar_app")
        cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(femina.id)])
        cursor.execute(statement)
