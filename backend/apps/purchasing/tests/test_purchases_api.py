"""Suppliers and purchases (2C): stock in, latest cost, what the shop owes, payments, cancels."""

from datetime import timedelta
from typing import Any
from uuid import uuid4

import pytest
from django.db import ProgrammingError, connection, transaction
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.catalog.models import Variant
from apps.inventory.models import StockMovement
from apps.inventory.tests.test_stock_api import staff
from apps.sales.tests.test_push import on_hand, owner, variants
from apps.tenancy.context import tenant_context

pytestmark = pytest.mark.django_db

TODAY = timezone.localdate().isoformat()


def supplier(browser: Any, name: str = "Surat Textiles", **extra: Any) -> dict[str, Any]:
    response = browser.post("/suppliers", {"name": name, **extra})
    assert response.status_code == 201, response.json()
    made: dict[str, Any] = response.json()
    return made


def purchase_body(supplier_id: str, lines: list[tuple[str, int, int]], **extra: Any) -> Any:
    """lines: (variant id, pieces, cost per piece before VAT)."""
    return {
        "clientUuid": str(uuid4()),
        "supplierId": supplier_id,
        "refNo": "4471",
        "billedOn": TODAY,
        "withVat": False,
        "paidNpr": 0,
        "paidBy": None,
        "lines": [{"variantId": v, "qty": q, "unitCostNpr": c} for v, q, c in lines],
        **extra,
    }


def buy(browser: Any, supplier_id: str, lines: list[tuple[str, int, int]], **extra: Any) -> Any:
    response = browser.post("/purchases", purchase_body(supplier_id, lines, **extra))
    assert response.status_code == 200, response.json()
    return response.json()


def cost_of(shop: Any, variant_id: str) -> int | None:
    with tenant_context(shop):
        cost: int | None = Variant.objects.for_tenant(shop).get(pk=variant_id).cost_npr
        return cost


def balance(browser: Any, supplier_id: str) -> int:
    owed: int = browser.get(f"/suppliers/{supplier_id}").json()["balanceNpr"]
    return owed


def statement(browser: Any, supplier_id: str) -> list[tuple[str, int, int]]:
    rows = browser.get(f"/suppliers/{supplier_id}/ledger").json()["results"]
    return [(r["kind"], r["amountNpr"], r["balanceAfterNpr"]) for r in reversed(rows)]


def test_suppliers_are_added_found_and_changed_with_unique_names(shops: Any) -> None:
    browser = owner()
    made = supplier(browser, "Surat Textiles", phone="9800000000", panNo="123456789")
    assert (made["balanceNpr"], made["isActive"], made["lastPurchaseOn"]) == (0, True, None)
    assert browser.post("/suppliers", {"name": "surat textiles"}).json()["code"] == "already_exists"
    assert browser.post("/suppliers", {"name": "Bad PAN", "panNo": "12"}).status_code == 400
    supplier(browser, "Birgunj Kapada")
    names = [s["name"] for s in browser.get("/suppliers?search=surat").json()["results"]]
    assert names == ["Surat Textiles"]

    changed = browser.patch(f"/suppliers/{made['id']}", {"isActive": False, "phone": "01-555"})
    assert (changed.json()["isActive"], changed.json()["phone"]) == (False, "01-555")
    assert [s["name"] for s in browser.get("/suppliers").json()["results"]] == ["Birgunj Kapada"]
    assert browser.get("/suppliers?show=all").json()["count"] == 2


def test_a_purchase_adds_stock_sets_the_latest_cost_and_is_owed(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)  # M: 3 at 1,500; L: 1 at 600
    seller = supplier(browser)
    body = purchase_body(
        seller["id"], [(ids["M"], 10, 1150), (ids["L"], 2, 640)], paidNpr=5000, paidBy="CASH"
    )
    saved = browser.post("/purchases", body).json()
    assert browser.post("/purchases", body).json()["id"] == saved["id"]  # a retry: saved once

    assert (saved["subtotalNpr"], saved["vatNpr"], saved["totalNpr"]) == (12780, 0, 12780)
    assert (saved["pieces"], saved["paidNpr"], saved["status"]) == (12, 5000, "POSTED")
    assert (on_hand(femina, ids["M"]), on_hand(femina, ids["L"])) == (13, 3)
    assert (cost_of(femina, ids["M"]), cost_of(femina, ids["L"])) == (1150, 640)
    with tenant_context(femina):
        moved = StockMovement.objects.for_tenant(femina).filter(kind="PURCHASE")
        assert sorted((m.qty_delta, m.unit_cost_npr) for m in moved) == [(2, 640), (10, 1150)]
    assert balance(browser, seller["id"]) == 7780
    assert statement(browser, seller["id"]) == [
        ("PURCHASE", 12780, 12780),
        ("PAYMENT", -5000, 7780),
    ]
    listed = browser.get(f"/purchases?supplierId={seller['id']}").json()["results"]
    assert [(p["refNo"], p["pieces"]) for p in listed] == [("4471", 12)]


def test_supplier_vat_is_kept_for_the_auditor_and_left_out_of_cost_unless_the_shop_counts_it(
    shops: Any,
) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)
    seller = supplier(browser)
    first = buy(browser, seller["id"], [(ids["M"], 3, 1155)], withVat=True)
    # 3 x 1,155 = 3,465; 13 % = 450.45, rounded half up per line: 450
    assert (first["subtotalNpr"], first["vatNpr"], first["totalNpr"]) == (3465, 450, 3915)
    assert (first["vatInCost"], cost_of(femina, ids["M"])) == (False, 1155)

    assert browser.patch("/shop", {"purchaseVatInCost": True}).json()["purchaseVatInCost"] is True
    second = buy(browser, seller["id"], [(ids["M"], 1, 1155)], withVat=True, refNo="4472")
    assert second["vatInCost"] is True
    assert cost_of(femina, ids["M"]) == 1155 + 150  # 150.15 → 150
    third = buy(browser, seller["id"], [(ids["L"], 1, 700)], refNo="4473")  # bill without VAT
    assert (third["vatNpr"], cost_of(femina, ids["L"])) == (0, 700)


def test_the_same_supplier_bill_is_refused_twice_unless_the_first_was_cancelled(
    shops: Any,
) -> None:
    browser = owner()
    ids = variants(browser)
    seller = supplier(browser)
    first = buy(browser, seller["id"], [(ids["M"], 1, 1000)], refNo="INV-9")
    again = browser.post(
        "/purchases", purchase_body(seller["id"], [(ids["M"], 1, 1000)], refNo="inv-9")
    )
    assert (again.status_code, again.json()["code"]) == (409, "supplier_bill_exists")
    other = supplier(browser, "Birgunj Kapada")
    buy(browser, other["id"], [(ids["M"], 1, 1000)], refNo="INV-9")  # another supplier's INV-9
    browser.post(f"/purchases/{first['id']}/cancel", {"reason": "Wrong pieces"})
    buy(browser, seller["id"], [(ids["M"], 1, 1000)], refNo="INV-9")


def test_cancelling_takes_the_pieces_out_and_the_amount_off_and_keeps_the_purchase(
    shops: Any,
) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)  # M: 3 at 1,500
    seller = supplier(browser)
    bought = buy(browser, seller["id"], [(ids["M"], 5, 1200)], paidNpr=6000, paidBy="BANK")
    assert cost_of(femina, ids["M"]) == 1200
    path = f"/purchases/{bought['id']}/cancel"
    assert browser.post(path, {"reason": ""}).status_code == 400

    cancelled = browser.post(path, {"reason": "Entered the wrong design"}).json()
    assert (cancelled["status"], cancelled["cancelReason"]) == (
        "CANCELLED",
        "Entered the wrong design",
    )
    assert (
        browser.post(path, {"reason": "Again"}).json()["cancelReason"] == "Entered the wrong design"
    )
    assert on_hand(femina, ids["M"]) == 3
    assert cost_of(femina, ids["M"]) == 1500  # the cost before is back
    # It was paid in full: now the supplier owes the shop.
    assert balance(browser, seller["id"]) == -6000
    assert statement(browser, seller["id"])[-1] == ("PURCHASE_CANCELLED", -6000, -6000)
    assert browser.get(f"/purchases/{bought['id']}").json()["status"] == "CANCELLED"


def test_cancelling_keeps_a_cost_set_since_and_may_take_stock_below_zero(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    ids = variants(browser)  # M: 3
    seller = supplier(browser)
    first = buy(browser, seller["id"], [(ids["M"], 5, 1200)], refNo="1")
    buy(browser, seller["id"], [(ids["M"], 1, 1200)], refNo="2")  # same cost, bought again
    lost = {"clientUuid": str(uuid4()), "variantId": ids["M"], "qtyDelta": -8, "reason": "LOST"}
    assert browser.post("/stock/adjustments", lost).json()["onHand"] == 1  # 3 + 5 + 1 - 8
    browser.post(f"/purchases/{first['id']}/cancel", {"reason": "Not ours"})
    assert on_hand(femina, ids["M"]) == -4
    assert cost_of(femina, ids["M"]) == 1200  # purchase 2 set it; it stays


def test_paying_a_supplier_brings_the_balance_down_never_below_what_is_owed(shops: Any) -> None:
    browser = owner()
    ids = variants(browser)
    seller = supplier(browser)
    buy(browser, seller["id"], [(ids["M"], 10, 1000)])
    pay = {"clientUuid": str(uuid4()), "amountNpr": 4000, "method": "QR", "paidOn": TODAY}
    assert browser.post(f"/suppliers/{seller['id']}/payments", pay).json()["balanceNpr"] == 6000
    assert browser.post(f"/suppliers/{seller['id']}/payments", pay).json()["balanceNpr"] == 6000
    too_much = {**pay, "clientUuid": str(uuid4()), "amountNpr": 6001}
    refused = browser.post(f"/suppliers/{seller['id']}/payments", too_much)
    assert (refused.status_code, refused.json()["code"]) == (409, "more_than_owed")

    paid = browser.get(f"/suppliers/{seller['id']}/ledger").json()["results"][0]
    reverse = f"/suppliers/{seller['id']}/payments/{paid['paymentId']}/reverse"
    assert browser.post(reverse, {"reason": "Paid twice by mistake"}).json()["balanceNpr"] == 10000
    assert browser.post(reverse, {"reason": "Again"}).json()["balanceNpr"] == 10000
    rows = browser.get(f"/suppliers/{seller['id']}/ledger").json()["results"]
    assert [(r["kind"], r["note"], r["reversed"]) for r in rows] == [
        ("PAYMENT_REVERSED", "Paid twice by mistake", False),
        ("PAYMENT", "", True),
        ("PURCHASE", "", False),
    ]


@pytest.mark.parametrize(
    ("change", "title"),
    [
        ({"paidNpr": 1, "paidBy": None}, "Say how it was paid"),
        ({"paidNpr": 1001}, "Paid must be between 0 and the total"),
        ({"billedOn": (timezone.localdate() + timedelta(days=1)).isoformat()}, "future"),
        ({"refNo": "  "}, ""),  # refused by the serializer: blank
    ],
)
def test_a_purchase_that_does_not_make_sense_is_refused(
    shops: Any, change: dict[str, Any], title: str
) -> None:
    browser = owner()
    ids = variants(browser)
    seller = supplier(browser)
    refused = browser.post(
        "/purchases", purchase_body(seller["id"], [(ids["M"], 1, 1000)], **change)
    )
    assert refused.status_code == 400
    assert title in refused.json()["title"]


def test_an_inactive_supplier_cannot_be_bought_from(shops: Any) -> None:
    browser = owner()
    ids = variants(browser)
    seller = supplier(browser)
    browser.patch(f"/suppliers/{seller['id']}", {"isActive": False})
    refused = browser.post("/purchases", purchase_body(seller["id"], [(ids["M"], 1, 1000)]))
    assert refused.json()["title"] == "This supplier is not active"


def test_another_shops_suppliers_purchases_and_items_are_out_of_reach(shops: Any) -> None:
    browser = owner()
    ids = variants(browser)
    seller = supplier(browser)
    bought = buy(browser, seller["id"], [(ids["M"], 2, 1000)])
    other = owner("other", "x@other.test")
    assert other.get("/suppliers?show=all").json()["count"] == 0
    assert other.get(f"/suppliers/{seller['id']}").status_code == 404
    assert other.patch(f"/suppliers/{seller['id']}", {"name": "Mine"}).status_code == 404
    assert other.get(f"/suppliers/{seller['id']}/ledger").status_code == 404
    pay = {"clientUuid": str(uuid4()), "amountNpr": 1, "method": "CASH", "paidOn": TODAY}
    assert other.post(f"/suppliers/{seller['id']}/payments", pay).status_code == 404
    assert other.get("/purchases").json()["results"] == []
    assert other.get(f"/purchases/{bought['id']}").status_code == 404
    assert other.post(f"/purchases/{bought['id']}/cancel", {"reason": "x"}).status_code == 404
    theirs = supplier(other, "Their supplier")
    refused = other.post("/purchases", purchase_body(theirs["id"], [(ids["M"], 1, 1)]))
    assert refused.json()["code"] == "unknown_variant"
    assert other.post("/purchases", purchase_body(seller["id"], [])).status_code == 400


def test_buying_needs_purchases_and_cost_prices_and_paying_needs_its_own_permission(
    shops: Any,
) -> None:
    femina, _ = shops
    browser = owner()
    seller = supplier(browser)
    buy(browser, seller["id"], [(variants(browser)["M"], 1, 1000)])
    viewer = staff(femina, "v@femina.test", ["catalog.view"])
    no_costs = staff(femina, "b@femina.test", ["purchases.create"])
    payer = staff(femina, "p@femina.test", ["suppliers.pay"])
    for someone in (viewer, no_costs, payer):
        assert someone.get("/suppliers").status_code == 403
        assert someone.get("/purchases").status_code == 403
    pay = {"clientUuid": str(uuid4()), "amountNpr": 100, "method": "CASH", "paidOn": TODAY}
    assert viewer.post(f"/suppliers/{seller['id']}/payments", pay).status_code == 403
    assert payer.post(f"/suppliers/{seller['id']}/payments", pay).status_code == 200


def test_purchases_payments_and_statements_are_append_only_for_the_app(shops: Any) -> None:
    femina, _ = shops
    browser = owner()
    seller = supplier(browser)
    buy(browser, seller["id"], [(variants(browser)["M"], 1, 1000)], paidNpr=500, paidBy="CASH")
    statements = [
        "UPDATE purchasing_purchase SET total_npr = 1",
        "UPDATE purchasing_purchase SET paid_npr = 0",
        "DELETE FROM purchasing_purchase",
        "UPDATE purchasing_purchaseline SET qty = 9",
        "DELETE FROM purchasing_purchaseline",
        "UPDATE purchasing_supplierpayment SET amount_npr = 1",
        "DELETE FROM purchasing_supplierpayment",
        "UPDATE purchasing_supplierledgerentry SET amount_npr = 1",
        "DELETE FROM purchasing_supplierledgerentry",
        "DELETE FROM purchasing_supplier",
    ]
    for statement_sql in statements:
        with (
            pytest.raises(ProgrammingError, match="permission denied"),
            transaction.atomic(),
            connection.cursor() as cursor,
        ):
            cursor.execute("SET LOCAL ROLE hisabsar_app")
            cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(femina.id)])
            cursor.execute(statement_sql)


def test_lists_and_statements_take_the_same_queries_however_many_rows(shops: Any) -> None:
    browser = owner()
    ids = variants(browser)
    seller = supplier(browser)
    buy(browser, seller["id"], [(ids["M"], 1, 1000)], refNo="1")
    paths = ["/suppliers", "/purchases", f"/suppliers/{seller['id']}/ledger"]
    few = []
    for path in paths:
        with CaptureQueriesContext(connection) as queries:
            browser.get(path)
        few.append(len(queries))
    for n in range(2, 5):
        supplier(browser, f"Supplier {n}")
        buy(browser, seller["id"], [(ids["M"], 1, 1000), (ids["L"], 2, 500)], refNo=str(n))
        pay = {"clientUuid": str(uuid4()), "amountNpr": 100, "method": "CASH", "paidOn": TODAY}
        browser.post(f"/suppliers/{seller['id']}/payments", pay)
    for path, before in zip(paths, few, strict=True):
        with CaptureQueriesContext(connection) as queries:
            browser.get(path)
        assert len(queries) == before, f"N+1 on {path}"
    detail_queries = []
    for _ in range(2):
        bought = buy(browser, seller["id"], [(ids["M"], 1, 1000)], refNo=str(uuid4())[:8])
        with CaptureQueriesContext(connection) as queries:
            browser.get(f"/purchases/{bought['id']}")
        detail_queries.append(len(queries))
    assert detail_queries[0] == detail_queries[1]
