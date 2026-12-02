import pytest
from django.db import IntegrityError, ProgrammingError, connection, transaction

from apps.catalog.models import PriceChange, Product, Variant
from apps.catalog.services import (
    ProductInput,
    VariantInput,
    add_variants,
    change_price,
    create_product,
    next_barcodes,
)
from apps.core.problems import ProblemError
from apps.tenancy.models import Tenant

KURTA = ProductInput(
    name="Cotton Kurta Set",
    code="A-12",
    variants=[
        VariantInput(size=s, colour=c, price_npr=2450, cost_npr=1500)
        for s in ("S", "M", "L")
        for c in ("Maroon", "Navy")
    ],
)


def test_creates_every_size_colour_with_its_own_barcode(shop: Tenant) -> None:
    product = create_product(tenant=shop, user=None, data=KURTA)
    variants = list(Variant.objects.for_tenant(shop).filter(product=product).order_by("barcode"))
    assert len(variants) == 6
    assert [v.barcode for v in variants] == [str(20_000_001 + i) for i in range(6)]
    assert {(v.size, v.colour) for v in variants} == {
        (s, c) for s in ("S", "M", "L") for c in ("Maroon", "Navy")
    }


def test_barcodes_continue_across_products_and_are_digits_only(shop: Tenant) -> None:
    create_product(tenant=shop, user=None, data=KURTA)
    assert next_barcodes(shop, 2) == ["20000007", "20000008"]
    assert all(b.isdigit() and len(b) == 8 for b in next_barcodes(shop, 3))


def test_design_code_must_be_unique_in_the_shop(shop: Tenant) -> None:
    create_product(tenant=shop, user=None, data=KURTA)
    with pytest.raises(ProblemError) as caught:
        create_product(tenant=shop, user=None, data=KURTA)
    assert caught.value.problem_code == "product_code_taken"
    assert Product.objects.for_tenant(shop).count() == 1  # nothing half-created


def test_the_same_size_and_colour_twice_is_refused(shop: Tenant) -> None:
    twice = ProductInput(name="Dupatta", code="D-03", variants=[VariantInput(colour="Peach")] * 2)
    with pytest.raises(ProblemError) as caught:
        create_product(tenant=shop, user=None, data=twice)
    assert caught.value.problem_code == "variant_exists"


def test_a_single_variant_product_needs_no_size_or_colour(shop: Tenant) -> None:
    product = create_product(
        tenant=shop,
        user=None,
        data=ProductInput(name="Gift bag", code="G-1", variants=[VariantInput(price_npr=50)]),
    )
    variant = Variant.objects.for_tenant(shop).get(product=product)
    assert (variant.size, variant.colour, variant.price_npr) == ("", "", 50)


def test_adding_a_new_colour_later(shop: Tenant) -> None:
    product = create_product(tenant=shop, user=None, data=KURTA)
    added = add_variants(
        tenant=shop, user=None, product=product, variants=[VariantInput(size="S", colour="Mustard")]
    )
    assert added[0].barcode == "20000007"
    with pytest.raises(ProblemError, match="already exists"):
        add_variants(
            tenant=shop,
            user=None,
            product=product,
            variants=[VariantInput(size="S", colour="Navy")],
        )


def test_price_change_keeps_history(shop: Tenant) -> None:
    product = create_product(tenant=shop, user=None, data=KURTA)
    variant = Variant.objects.for_tenant(shop).filter(product=product).first()
    assert variant is not None
    change_price(tenant=shop, user=None, variant=variant, new_price_npr=2650, reason="New stock")
    change_price(tenant=shop, user=None, variant=variant, new_price_npr=2650)  # no-op
    history = list(PriceChange.objects.for_tenant(shop).filter(variant=variant))
    assert [(h.old_price_npr, h.new_price_npr, h.reason) for h in history] == [
        (2450, 2650, "New stock")
    ]


def test_database_refuses_negative_prices(shop: Tenant) -> None:
    product = create_product(tenant=shop, user=None, data=KURTA)
    with pytest.raises(IntegrityError, match="price_not_negative"), transaction.atomic():
        Variant.objects.create(tenant=shop, product=product, barcode="X1", price_npr=-1)


def test_price_history_is_append_only_for_the_app(shop: Tenant) -> None:
    product = create_product(tenant=shop, user=None, data=KURTA)
    variant = Variant.objects.for_tenant(shop).filter(product=product).first()
    assert variant is not None
    change_price(tenant=shop, user=None, variant=variant, new_price_npr=1)
    with (
        pytest.raises(ProgrammingError, match="permission denied"),
        transaction.atomic(),
        connection.cursor() as cursor,
    ):
        cursor.execute("SET LOCAL ROLE hisabsar_app")
        cursor.execute("SELECT set_config('app.tenant_id', %s, true)", [str(shop.id)])
        cursor.execute("UPDATE catalog_pricechange SET new_price_npr = 0")
