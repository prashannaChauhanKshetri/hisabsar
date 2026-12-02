import pytest
from django.db import ProgrammingError, connection, transaction
from django.db.models import Sum

from apps.catalog.models import Variant
from apps.catalog.services import ProductInput, VariantInput, create_product
from apps.core.problems import ProblemError
from apps.inventory.models import StockLevel, StockMovement
from apps.inventory.services import record_movement
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Outlet, Tenant

pytestmark = pytest.mark.django_db


@pytest.fixture
def shop() -> Tenant:
    tenant = Tenant.objects.create(slug="femina", name="Femina")
    with tenant_context(tenant):
        Outlet.objects.create(tenant=tenant, name="Main", is_default=True)
    return tenant


def _kurta(shop: Tenant) -> list[Variant]:
    product = create_product(
        tenant=shop,
        user=None,
        data=ProductInput(
            name="Cotton Kurta Set",
            code="A-12",
            variants=[
                VariantInput(
                    size="M", colour="Maroon", price_npr=2450, cost_npr=1500, opening_qty=4
                ),
                VariantInput(size="L", colour="Maroon", price_npr=2450, cost_npr=1500),
            ],
        ),
    )
    return list(Variant.objects.for_tenant(shop).filter(product=product).order_by("size"))


def _on_hand(shop: Tenant, variant: Variant) -> int:
    level = StockLevel.objects.for_tenant(shop).filter(variant=variant).first()
    return level.on_hand if level else 0


def test_opening_stock_from_the_grid(shop: Tenant) -> None:
    with tenant_context(shop):
        large, medium = _kurta(shop)
        assert _on_hand(shop, medium) == 4
        assert _on_hand(shop, large) == 0  # nothing typed, no movement
        opening = StockMovement.objects.for_tenant(shop).get(variant=medium)
        assert (opening.kind, opening.qty_delta, opening.unit_cost_npr) == ("OPENING", 4, 1500)
        assert opening.source_type == "Product"


def test_the_total_always_equals_the_ledger(shop: Tenant) -> None:
    with tenant_context(shop):
        _, medium = _kurta(shop)
        outlet = Outlet.objects.for_tenant(shop).get()
        for delta, kind in [(-1, "SALE"), (-1, "SALE"), (1, "RETURN"), (6, "PURCHASE")]:
            record_movement(
                tenant=shop, user=None, outlet=outlet, variant=medium, qty_delta=delta, kind=kind
            )
        ledger = (
            StockMovement.objects.for_tenant(shop)
            .filter(variant=medium)
            .aggregate(total=Sum("qty_delta"))["total"]
        )
        assert _on_hand(shop, medium) == ledger == 9


def test_selling_beyond_recorded_stock_is_allowed(shop: Tenant) -> None:
    """P8: the item is already in the customer's hand; the level shows the shortfall."""
    with tenant_context(shop):
        large, _ = _kurta(shop)
        outlet = Outlet.objects.for_tenant(shop).get()
        record_movement(
            tenant=shop, user=None, outlet=outlet, variant=large, qty_delta=-1, kind="SALE"
        )
        assert _on_hand(shop, large) == -1


def test_zero_and_unexplained_adjustments_are_refused(shop: Tenant) -> None:
    with tenant_context(shop):
        large, _ = _kurta(shop)
        outlet = Outlet.objects.for_tenant(shop).get()
        with pytest.raises(ProblemError, match="cannot be 0"):
            record_movement(
                tenant=shop, user=None, outlet=outlet, variant=large, qty_delta=0, kind="SALE"
            )
        with pytest.raises(ProblemError, match="reason"):
            record_movement(
                tenant=shop,
                user=None,
                outlet=outlet,
                variant=large,
                qty_delta=-2,
                kind="ADJUSTMENT",
            )


def test_the_ledger_is_append_only_for_the_app(shop: Tenant) -> None:
    with tenant_context(shop):
        _kurta(shop)
    with (
        pytest.raises(ProgrammingError, match="permission denied"),
        transaction.atomic(),
        connection.cursor() as cursor,
    ):
        cursor.execute("SET LOCAL ROLE hisabsar_app")
        cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(shop.id)])
        cursor.execute("DELETE FROM inventory_stockmovement")
