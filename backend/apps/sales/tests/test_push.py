"""POST /sync/push end to end: bills saved once, checked, isolated per shop, constant queries."""

from typing import Any
from uuid import uuid4

import pytest
from django.db import ProgrammingError, connection, transaction
from django.test.utils import CaptureQueriesContext

from apps.accounts.models import Membership, Role, User
from apps.core.testing import Browser
from apps.inventory.models import StockLevel, StockMovement
from apps.sales import services
from apps.sales.models import BillSequence, Payment, Sale, SaleLine
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Register, Tenant

pytestmark = pytest.mark.django_db

# 3 December 2026, 10:00 in Nepal: BS 2083 Mangsir, fiscal year 2083/84.
BILLED_AT = "2026-12-03T10:00:00+05:45"
GRID = {
    "code": "A-12",
    "name": "Cotton Kurta Set",
    "variants": [
        {"size": "M", "colour": "Maroon", "priceNpr": 2450, "costNpr": 1500, "openingQty": 3},
        {"size": "L", "colour": "Maroon", "priceNpr": 1000, "costNpr": 600, "openingQty": 1},
    ],
}


def owner(shop: str = "femina", email: str = "owner@femina.test") -> Browser:
    browser = Browser(shop=shop)
    assert browser.log_in(email=email).status_code == 200
    return browser


def register_id(tenant: Tenant) -> str:
    with tenant_context(tenant):
        return str(Register.objects.for_tenant(tenant).get(code="R1").pk)


def variants(browser: Browser) -> dict[str, str]:
    """Size → variant id of a new A-12 product."""
    body = browser.post("/products", GRID).json()
    return {v["size"]: v["id"] for v in body["variants"]}


def bill(variant_id: str, seq: int = 1, **overrides: Any) -> dict[str, Any]:
    """One M kurta, NPR 2,450, paid in cash with NPR 2,500 handed over."""
    return {
        "clientUuid": str(uuid4()),
        "billNo": f"FEM-R1-8384-{seq:06d}",
        "seq": seq,
        "billedAt": BILLED_AT,
        "vatMode": "none",
        "vatRateBp": 1300,
        "billDiscount": None,
        "lines": [{"variantId": variant_id, "qty": 1, "unitPriceNpr": 2450, "discount": None}],
        "payments": [{"method": "CASH", "amountNpr": 2450, "tenderedNpr": 2500}],
        "totals": {"subtotalNpr": 2450, "discountNpr": 0, "vatNpr": 0, "totalNpr": 2450},
        **overrides,
    }


def push(browser: Browser, shop: Tenant, *bills: dict[str, Any]) -> list[dict[str, Any]]:
    response = browser.post("/sync/push", {"registerId": register_id(shop), "sales": list(bills)})
    assert response.status_code == 200, response.json()
    results: list[dict[str, Any]] = response.json()["results"]
    return results


def on_hand(shop: Tenant, variant_id: str) -> int:
    with tenant_context(shop):
        level: StockLevel = StockLevel.objects.for_tenant(shop).get(variant_id=variant_id)
        return level.on_hand


def test_a_bill_is_saved_with_its_lines_payments_and_stock(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    sent = bill(ids["M"])
    [result] = push(browser, femina, sent)
    assert result["status"] == "saved"
    assert result["billNo"] == "FEM-R1-8384-000001"
    assert result["code"] is None

    with tenant_context(femina):
        sale = Sale.objects.for_tenant(femina).get(pk=result["saleId"])
        assert (sale.subtotal_npr, sale.total_npr, sale.fiscal_year_bs, sale.seq) == (
            2450,
            2450,
            "8384",
            1,
        )
        line = SaleLine.objects.for_tenant(femina).get(sale=sale)
        # A copy of what was sold, including the cost then (for profit reports).
        assert (line.product_name, line.size, line.colour, line.unit_cost_npr) == (
            "Cotton Kurta Set",
            "M",
            "Maroon",
            1500,
        )
        payment = Payment.objects.for_tenant(femina).get(sale=sale)
        assert (payment.amount_npr, payment.tendered_npr, payment.change_npr) == (2450, 2500, 50)
        movement = StockMovement.objects.for_tenant(femina).get(kind="SALE")
        assert (movement.qty_delta, movement.source_id) == (-1, str(sale.pk))
        sequence = BillSequence.objects.for_tenant(femina).get()
        assert (sequence.fiscal_year_bs, sequence.last_seq) == ("8384", 1)
    assert on_hand(femina, ids["M"]) == 2


def test_pushing_again_is_safe_nothing_is_counted_twice(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    sent = bill(ids["M"])
    first = push(browser, femina, sent)[0]
    # A retry after a lost answer, and the same bill twice in one push.
    again = push(browser, femina, sent, sent)
    assert [r["status"] for r in again] == ["duplicate", "duplicate"]
    assert {r["saleId"] for r in again} == {first["saleId"]}
    assert on_hand(femina, ids["M"]) == 2
    with tenant_context(femina):
        assert Sale.objects.for_tenant(femina).count() == 1


def test_a_retry_racing_the_first_push_is_a_duplicate_not_an_error(
    shops: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Two requests with the same bill at once: both pass the "already here?" check, the database's
    unique key stops the second insert, and the answer is still "duplicate"."""
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    sent = bill(ids["M"])
    push(browser, femina, sent)
    real = services._existing
    calls = {"n": 0}

    def first_check_misses(tenant: Tenant, client_uuid: Any) -> Any:
        calls["n"] += 1
        return None if calls["n"] == 1 else real(tenant, client_uuid)

    monkeypatch.setattr(services, "_existing", first_check_misses)
    assert push(browser, femina, sent)[0]["status"] == "duplicate"
    assert on_hand(femina, ids["M"]) == 2


def test_a_refused_bill_does_not_block_the_next_one(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    wrong = bill(ids["M"], 1, totals={**bill(ids["M"])["totals"], "totalNpr": 2000})
    right = bill(ids["M"], 2)
    results = push(browser, femina, wrong, right)
    assert [(r["status"], r["code"]) for r in results] == [
        ("refused", "totals_mismatch"),
        ("saved", None),
    ]
    assert on_hand(femina, ids["M"]) == 2  # only the saved bill took stock


@pytest.mark.parametrize(
    ("change", "code"),
    [
        ({"billNo": "FEM-R1-8283-000001"}, "bill_number_invalid"),  # wrong fiscal year
        ({"billNo": "ABC-R1-8384-000001"}, "bill_number_invalid"),  # wrong prefix
        ({"payments": [{"method": "CASH", "amountNpr": 2000}]}, "payments_mismatch"),
        (
            {"payments": [{"method": "QR_STATIC", "amountNpr": 2450, "tenderedNpr": 2500}]},
            "payments_mismatch",  # only cash has change
        ),
        (
            {"billDiscount": {"type": "npr", "value": 3000}},
            "invalid_discount",
        ),
    ],
)
def test_bills_that_do_not_add_up_are_refused(
    shops: Any, change: dict[str, Any], code: str
) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    [result] = push(browser, femina, bill(ids["M"], **change))
    assert (result["status"], result["code"]) == ("refused", code)
    with tenant_context(femina):
        assert not Sale.objects.for_tenant(femina).exists()


def test_a_number_another_device_already_used_becomes_the_next_free_one(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    push(browser, femina, bill(ids["M"], 7))
    # The other device printed 7 and 8 on the same register while offline.
    clash, fine = bill(ids["M"], 7), bill(ids["M"], 8)
    results = push(browser, femina, clash, fine)
    # 8 keeps the number on the customer's paper; only 7 changes, and not to 8.
    assert [(r["status"], r["billNo"]) for r in results] == [
        ("saved", "FEM-R1-8384-000009"),
        ("saved", "FEM-R1-8384-000008"),
    ]
    # A retry after a lost answer still tells the device the new number.
    [again] = push(browser, femina, clash)
    assert (again["status"], again["billNo"]) == ("duplicate", "FEM-R1-8384-000009")
    with tenant_context(femina):
        printed = Sale.objects.for_tenant(femina).order_by("seq").values_list("printed_bill_no")
        assert [p for (p,) in printed] == ["", "", "FEM-R1-8384-000007"]
        assert BillSequence.objects.for_tenant(femina).get().last_seq == 9


def test_split_payment_discounts_and_vat_added_on_top(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    # M 2,450 - 10 % (245) = 2,205; L 1,000 x 2 = 2,000; bill discount 105 spread 55 / 50;
    # nets 2,150 and 1,950; VAT 13 % 280 (279.5 rounds up) and 254 (253.5 rounds up).
    sent = bill(
        ids["M"],
        vatMode="added",
        billDiscount={"type": "npr", "value": 105},
        lines=[
            {
                "variantId": ids["M"],
                "qty": 1,
                "unitPriceNpr": 2450,
                "discount": {"type": "percent", "value": 10},
            },
            {"variantId": ids["L"], "qty": 2, "unitPriceNpr": 1000, "discount": None},
        ],
        totals={"subtotalNpr": 4450, "discountNpr": 350, "vatNpr": 534, "totalNpr": 4634},
        payments=[
            {"method": "QR_STATIC", "amountNpr": 3000},
            {"method": "CASH", "amountNpr": 1634, "tenderedNpr": 2000},
        ],
    )
    [result] = push(browser, femina, sent)
    assert result["status"] == "saved", result
    with tenant_context(femina):
        lines = SaleLine.objects.for_tenant(femina).order_by("position")
        assert [(x.line_discount_npr, x.bill_discount_npr, x.vat_npr) for x in lines] == [
            (245, 55, 280),
            (0, 50, 254),
        ]
        cash = Payment.objects.for_tenant(femina).get(method="CASH")
        assert cash.change_npr == 366
    assert on_hand(femina, ids["L"]) == -1  # sold beyond recorded stock is allowed (P8)


def test_the_bill_counter_keeps_the_highest_number(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    push(browser, femina, bill(ids["M"], 5), bill(ids["L"], 3))
    with tenant_context(femina):
        assert BillSequence.objects.for_tenant(femina).get().last_seq == 5


def test_another_shop_cannot_push_to_femina_or_sell_its_items(shops: Any) -> None:
    femina, other_shop = shops
    ids = variants(owner())
    other = owner("other", "x@other.test")
    to_femina = other.post(
        "/sync/push", {"registerId": register_id(femina), "sales": [bill(ids["M"])]}
    )
    assert (to_femina.status_code, to_femina.json()["code"]) == (400, "unknown_register")

    own_till = bill(ids["M"], billNo="OTH-R1-8384-000001")
    [result] = push(other, other_shop, own_till)
    assert (result["status"], result["code"]) == ("refused", "unknown_variant")
    assert on_hand(femina, ids["M"]) == 3


def test_staff_without_sales_create_cannot_push(shops: Any) -> None:
    femina, _ = shops
    with tenant_context(femina):
        role = Role.objects.create(tenant=femina, name="Viewer", permissions=["catalog.view"])
        user = User.objects.create_user("v@femina.test", "a-long-password", full_name="V")
        Membership.objects.create(tenant=femina, user=user, role=role)
    browser = Browser()
    assert browser.log_in(email="v@femina.test", password="a-long-password").status_code == 200
    response = browser.post("/sync/push", {"registerId": register_id(femina), "sales": []})
    assert response.status_code == 403


def statements(queries: CaptureQueriesContext) -> int:
    return sum(1 for q in queries if not q["sql"].startswith(("SAVEPOINT", "RELEASE SAVEPOINT")))


def test_queries_do_not_grow_with_the_number_of_lines(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    with CaptureQueriesContext(connection) as one_line:
        push(browser, femina, bill(ids["M"], 1))
    many = bill(
        ids["M"],
        2,
        lines=[{"variantId": ids["L"], "qty": 1, "unitPriceNpr": 1000, "discount": None}] * 10
        + [{"variantId": ids["M"], "qty": 1, "unitPriceNpr": 2450, "discount": None}],
        totals={"subtotalNpr": 12450, "discountNpr": 0, "vatNpr": 0, "totalNpr": 12450},
        payments=[{"method": "CASH", "amountNpr": 12450}],
    )
    with CaptureQueriesContext(connection) as eleven_lines:
        assert push(browser, femina, many)[0]["status"] == "saved"
    assert statements(eleven_lines) == statements(one_line), "N+1: queries grow with lines"
    assert on_hand(femina, ids["L"]) == -9


def test_bills_are_append_only_for_the_app(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    push(browser, femina, bill(variants(browser)["M"]))
    statements = [
        "UPDATE sales_saleline SET qty = 2",
        "DELETE FROM sales_saleline",
        "UPDATE sales_payment SET amount_npr = 1",
        "DELETE FROM sales_payment",
        "DELETE FROM sales_sale",
        "UPDATE sales_refund SET amount_npr = 1",
        "DELETE FROM sales_refund",
        "UPDATE sales_salereturn SET total_npr = 1",
        "DELETE FROM sales_salereturnline",
    ]
    for statement in statements:
        with (
            pytest.raises(ProgrammingError, match="permission denied"),
            transaction.atomic(),
            connection.cursor() as cursor,
        ):
            cursor.execute("SET LOCAL ROLE hisabsar_app")
            cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(femina.id)])
            cursor.execute(statement)
