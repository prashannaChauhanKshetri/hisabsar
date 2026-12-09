"""The cash book and expenses (2F): every counter-day agrees with Day close; expenses outside the
drawer never touch it; a wrong one is reversed, never deleted."""

from io import BytesIO
from typing import Any
from uuid import uuid4

import pytest
from django.db import ProgrammingError, connection, transaction
from django.test.utils import CaptureQueriesContext
from openpyxl import load_workbook

from apps.cashbook.models import Expense
from apps.core.testing import Browser
from apps.parties.tests.test_customers_api import customer, on_credit, receive
from apps.purchasing.tests.test_purchases_api import buy, supplier
from apps.reports.tests.test_dashboard import today
from apps.reports.tests.test_purchases_report import _clerk, pay
from apps.sales.tests.test_push import bill, owner, push, variants
from apps.tenancy.context import tenant_context

from .test_cash_day import day, opened, send, step
from .test_day_close import close, count

pytestmark = pytest.mark.django_db


def period() -> str:
    return f"firstDay={today()}&lastDay={today()}"


def expense_step(day_uuid: str, amount: int, note: str, what_for: str = "") -> dict[str, Any]:
    return {**step("EXPENSE", day_uuid, amount, note), "whatFor": what_for}


def add_expense(browser: Browser, amount: int, **extra: Any) -> Any:
    body = {
        "clientUuid": str(uuid4()),
        "spentOn": str(today()),
        "amountNpr": amount,
        "paidFrom": "BANK",
        **extra,
    }
    return browser.post("/expenses", body)


def two_days(browser: Browser, shop: Any) -> tuple[str, str]:
    """Day 1: float 2,000; a cash bill 2,450; a bill cancelled (2,450 back); 1,000 of credit paid
    back in cash; cash in 500, out 300, rent 200 from the drawer; counted 50 short. Day 2: float
    1,500 and a cash bill of 2,450, counted right. Also rent by bank, and a supplier paid."""
    ids = variants(browser)
    sita = customer(browser)
    uuid = opened(browser, shop)
    push(browser, shop, bill(ids["M"], 1), on_credit(ids["L"], sita["id"], 2))
    [wrong] = push(browser, shop, bill(ids["M"], 3))
    assert browser.post(f"/sales/{wrong['saleId']}/cancel", {"reason": "x"}).status_code == 200
    assert receive(browser, shop, sita["id"], 1000).status_code == 200
    send(
        browser,
        shop,
        step("CASH_IN", uuid, 500, "Change"),
        step("CASH_OUT", uuid, 300, "Taken home"),
        expense_step(uuid, 200, "Shop rent, part", "RENT"),
    )
    # 2,000 + 2,450 + 2,450 - 2,450 + 1,000 + 500 - 300 - 200 = 5,450
    first = close(
        browser,
        shop,
        count({1000: 5, 100: 4}, expectedCashNpr=5450, cashReason="Gave change twice"),
    )
    assert first["http"] == 200, first
    opened(browser, shop, 1500)
    push(browser, shop, bill(ids["M"], 4))
    second = close(browser, shop, count({1000: 3, 500: 1, 100: 4, 50: 1}, expectedCashNpr=3950))
    assert second["http"] == 200, second
    assert add_expense(browser, 8000, whatFor="RENT", note="Mangsir rent").status_code == 200
    shop_supplier = supplier(browser)
    buy(browser, shop_supplier["id"], [(ids["M"], 2, 1000)])
    pay(browser, shop_supplier["id"], 1200, "CASH")
    return str(first["id"]), str(second["id"])


def test_each_counter_day_agrees_with_day_close(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    first_id, second_id = two_days(browser, femina)
    book = browser.get(f"/cash/book?{period()}").json()
    first, second = book["rows"]
    assert (first["id"], second["id"]) == (first_id, second_id)  # oldest first
    for row in (first, second):
        kept = browser.get(f"/cash/days/{row['id']}").json()
        s, closing = kept["summary"], kept["closing"]
        assert (row["floatNpr"], row["cashSalesNpr"], row["cashRefundsNpr"]) == (
            s["floatNpr"],
            s["cashSalesNpr"],
            s["cashRefundsNpr"],
        )
        assert (row["creditReceivedCashNpr"], row["cashInNpr"], row["cashOutNpr"]) == (
            s["creditReceivedCashNpr"],
            s["cashInNpr"],
            s["cashOutNpr"],
        )
        assert (row["expensesNpr"], row["expectedCashNpr"], row["countedCashNpr"]) == (
            s["expensesNpr"],
            closing["expectedCashNpr"],
            closing["countedCashNpr"],
        )
        assert row["differenceNpr"] == closing["countedCashNpr"] - closing["expectedCashNpr"]
    assert (first["cashSalesNpr"], first["cashRefundsNpr"]) == (4900, 2450)
    assert (first["creditReceivedCashNpr"], first["expensesNpr"]) == (1000, 200)
    assert (first["expectedCashNpr"], first["countedCashNpr"], first["differenceNpr"]) == (
        5450,
        5400,
        -50,
    )
    assert first["cashReason"] == "Gave change twice"
    assert first["leftNpr"] == 5400 - 1500  # counted, less the next day's float
    assert (second["differenceNpr"], second["leftNpr"]) == (0, None)  # not opened again yet
    assert (first["closedBy"], first["registerCode"], first["status"]) == (
        "Sunita Thapa",
        "R1",
        "CLOSED",
    )
    total = book["total"]
    assert (total["cashSalesNpr"], total["differenceNpr"], total["leftNpr"]) == (7350, -50, 3900)
    # The rent paid by bank never touches the drawer, nor does the supplier's payment.
    assert total["expensesNpr"] == 200
    [paid] = book["supplierPayments"]
    assert (paid["supplier"], paid["method"], paid["amountNpr"]) == ("Surat Textiles", "CASH", 1200)
    assert book["supplierPaymentsNpr"] == 1200


def test_a_day_opens_into_its_cash_steps_with_a_running_balance(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    first_id, _ = two_days(browser, femina)
    found = browser.get(f"/cash/book/{first_id}").json()
    steps = [(s["kind"], s["amountNpr"]) for s in found["steps"]]
    assert steps[0] == ("OPEN", 2000)
    assert sorted(steps[1:]) == sorted(
        [
            ("SALE", 2450),
            ("SALE", 2450),
            ("REFUND", -2450),
            ("CREDIT_RECEIVED", 1000),
            ("CASH_IN", 500),
            ("CASH_OUT", -300),
            ("EXPENSE", -200),
        ]
    )
    assert found["steps"][-1]["runningNpr"] == found["row"]["expectedCashNpr"] == 5450
    rent = next(s for s in found["steps"] if s["kind"] == "EXPENSE")
    assert (rent["detail"], rent["whatFor"]) == ("Shop rent, part", "RENT")
    credit = next(s for s in found["steps"] if s["kind"] == "CREDIT_RECEIVED")
    assert credit["detail"] == "Sita Sharma"


def test_the_open_day_is_last_and_counts_what_has_come_so_far(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    uuid = opened(browser, femina)
    push(browser, femina, bill(variants(browser)["M"]))
    send(browser, femina, expense_step(uuid, 100, "Tea", "TEA"))
    [row] = browser.get(f"/cash/book?{period()}").json()["rows"]
    assert row["status"] == "OPEN"
    assert row["expectedCashNpr"] == (day(browser, femina) or {})["summary"]["expectedCashNpr"]
    assert (row["countedCashNpr"], row["differenceNpr"], row["leftNpr"]) == (None, None, None)


def test_expenses_from_the_drawer_and_outside_it_grouped_by_what_for(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    two_days(browser, femina)
    tea = add_expense(browser, 150, paidFrom="OWNER", whatFor="TEA").json()
    loose = add_expense(browser, 90, paidFrom="QR", note="Thread").json()
    assert (tea["paidFrom"], tea["whatFor"], tea["by"]) == ("OWNER", "TEA", "Sunita Thapa")

    reversed_ = browser.post(f"/expenses/{loose['id']}/reverse", {"reason": "Typed twice"})
    assert reversed_.status_code == 200
    assert (reversed_.json()["reverseReason"], reversed_.json()["reversedBy"]) == (
        "Typed twice",
        "Sunita Thapa",
    )
    again = browser.post(f"/expenses/{loose['id']}/reverse", {"reason": "Again"})
    assert again.json()["reverseReason"] == "Typed twice"  # reversing twice changes nothing

    found = browser.get(f"/expenses?{period()}").json()
    assert [(r["paidFrom"], r["amountNpr"]) for r in found["rows"]] == [
        ("QR", 90),  # newest first, the reversed one still listed
        ("OWNER", 150),
        ("BANK", 8000),
        ("DRAWER", 200),
    ]
    drawer = found["rows"][-1]
    assert (drawer["registerCode"], drawer["whatFor"], drawer["note"]) == (
        "R1",
        "RENT",
        "Shop rent, part",
    )
    assert (found["totalNpr"], found["drawerNpr"], found["outsideNpr"]) == (8350, 200, 8150)
    assert found["byWhatFor"] == [
        {"whatFor": "RENT", "amountNpr": 8200},
        {"whatFor": "TEA", "amountNpr": 150},
    ]
    # Day close never changes: the closed days are as they were.
    assert browser.get(f"/cash/book?{period()}").json()["total"]["expensesNpr"] == 200


def test_an_expense_is_checked_and_sending_it_again_is_safe(shops: Any) -> None:
    browser = owner()
    body = {"clientUuid": str(uuid4()), "spentOn": str(today()), "amountNpr": 500}
    first = browser.post("/expenses", {**body, "paidFrom": "BANK"})
    again = browser.post("/expenses", {**body, "paidFrom": "BANK"})
    assert first.json()["id"] == again.json()["id"]
    assert browser.post("/expenses", {**body, "paidFrom": "DRAWER"}).status_code == 400
    assert add_expense(browser, 0).status_code == 400
    assert add_expense(browser, 10, whatFor="FOOD").status_code == 400
    tomorrow = today().toordinal() + 1
    future = add_expense(browser, 10, spentOn=str(today().fromordinal(tomorrow)))
    assert (future.status_code, future.json()["code"]) == (400, "validation_error")
    no_reason = browser.post(f"/expenses/{first.json()['id']}/reverse", {"reason": "  "})
    assert no_reason.status_code == 400


def test_the_excel_files_have_the_days_and_the_expenses(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    two_days(browser, femina)
    response = browser.get(f"/cash/book:export?{period()}&language=ne")
    assert response.status_code == 200
    assert response["Content-Disposition"].startswith('attachment; filename="femina-cash-book-')
    book = load_workbook(BytesIO(response.content))
    assert book.sheetnames == ["नगद खाता", "सप्लायरलाई तिरेको"]
    rows = [list(r) for r in book.worksheets[0].iter_rows(values_only=True)]
    heading = next(n for n, r in enumerate(rows) if r[0] == "दिन")
    first = rows[heading + 1]
    assert first[2:6] == ["R1", "बन्द", 2000, 4900]
    assert first[-4:] == [5400, -50, "Gave change twice", 3900]
    assert rows[heading + 3][0] == "जम्मा"
    paid = [list(r) for r in book.worksheets[1].iter_rows(values_only=True)]
    assert ["Surat Textiles", "नगद", 1200] in [r[2:5] for r in paid]

    loose = add_expense(browser, 90, paidFrom="QR").json()
    browser.post(f"/expenses/{loose['id']}/reverse", {"reason": "Typed twice"})
    sheet = load_workbook(BytesIO(browser.get(f"/expenses:export?{period()}").content)).active
    assert sheet is not None
    values = [list(r) for r in sheet.iter_rows(values_only=True)]
    heading = next(n for n, r in enumerate(values) if r[0] == "Day")
    assert [r[2:5] for r in values[heading + 1 : heading + 4]] == [
        ["Rent", "Drawer", 200],
        ["Rent", "Bank", 8000],
        ["Not grouped", "QR", None],  # reversed: not added up
    ]
    assert values[heading + 3][-2:] == [90, "Typed twice"]


def test_each_shop_sees_its_own_and_closing_days_is_needed(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    first_id, _ = two_days(browser, femina)
    expense = browser.get(f"/expenses?{period()}").json()["rows"][0]
    other = owner("other", "x@other.test")
    assert other.get(f"/cash/book?{period()}").json()["rows"] == []
    assert other.get(f"/expenses?{period()}").json()["rows"] == []
    assert other.get(f"/cash/book/{first_id}").status_code == 404
    reverse = other.post(f"/expenses/{expense['id']}/reverse", {"reason": "Not ours"})
    assert reverse.status_code == 404

    clerk = _clerk(femina, ["sales.create"])  # sells, but does not close days
    for path in ("/cash/book", "/cash/book:export", "/expenses", "/expenses:export"):
        assert clerk.get(f"{path}?{period()}").status_code == 403, path
    assert clerk.get(f"/cash/book/{first_id}").status_code == 403
    assert add_expense(clerk, 100).status_code == 403
    assert clerk.post(f"/expenses/{expense['id']}/reverse", {"reason": "x"}).status_code == 403


def test_the_period_is_checked(shops: Any) -> None:
    backwards = f"firstDay={today()}&lastDay={today().fromordinal(today().toordinal() - 1)}"
    for path in ("/cash/book", "/cash/book:export", "/expenses", "/expenses:export"):
        assert owner().get(f"{path}?{backwards}").status_code == 400, path


def test_queries_do_not_grow_with_days_or_expenses(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    two_days(browser, femina)
    with CaptureQueriesContext(connection) as few_book:
        browser.get(f"/cash/book?{period()}")
    with CaptureQueriesContext(connection) as few_expenses:
        browser.get(f"/expenses?{period()}")
    for n in range(3):
        uuid = opened(browser, femina, 1000)
        send(browser, femina, expense_step(uuid, 10, f"Tea {n}", "TEA"))
        close(browser, femina, count({500: 1, 100: 4, 50: 1, 20: 2}, expectedCashNpr=990))
        add_expense(browser, 100 + n, paidFrom="OWNER")
    with CaptureQueriesContext(connection) as many_book:
        assert len(browser.get(f"/cash/book?{period()}").json()["rows"]) == 5
    with CaptureQueriesContext(connection) as many_expenses:
        assert len(browser.get(f"/expenses?{period()}").json()["rows"]) == 8
    assert len(many_book) == len(few_book), "N+1: the cash book grows with days"
    assert len(many_expenses) == len(few_expenses), "N+1: expenses grow with rows"


def test_expenses_are_append_only_for_the_app(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    made = add_expense(browser, 500).json()
    for sql in (
        "UPDATE cashbook_expense SET amount_npr = 1",
        "UPDATE cashbook_expense SET what_for = 'TEA'",
        "DELETE FROM cashbook_expense",
        "UPDATE cashbook_cashmovement SET what_for = 'TEA'",
    ):
        with (
            pytest.raises(ProgrammingError, match="permission denied"),
            transaction.atomic(),
            connection.cursor() as cursor,
        ):
            cursor.execute("SET LOCAL ROLE hisabsar_app")
            cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(femina.id)])
            cursor.execute(sql)
    with tenant_context(femina):
        assert Expense.objects.for_tenant(femina).get(pk=made["id"]).amount_npr == 500
