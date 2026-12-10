"""Reading the catalog (plan §11: reads in selectors, no N+1 queries)."""

from django.db.models import (
    CharField,
    IntegerField,
    OuterRef,
    Prefetch,
    Q,
    QuerySet,
    Subquery,
    Sum,
    Value,
)
from django.db.models.functions import Cast, Coalesce

from apps.inventory.models import StockAdjustment, StockMovement
from apps.tenancy.models import Tenant

from .models import Category, OptionValue, PriceChange, Product, ProductPhoto, Variant


def options(tenant: Tenant, kind: str | None = None) -> QuerySet[OptionValue]:
    qs = OptionValue.objects.for_tenant(tenant)
    return qs.filter(kind=kind) if kind else qs


def categories(tenant: Tenant) -> QuerySet[Category]:
    return Category.objects.for_tenant(tenant)


def _variants_with_stock(tenant: Tenant) -> QuerySet[Variant]:
    """Variants with `on_hand` summed over the shop's outlets, in one query."""
    qs: QuerySet[Variant] = (
        Variant.objects.for_tenant(tenant)
        .annotate(
            on_hand=Coalesce(Sum("stock_levels__on_hand"), Value(0), output_field=IntegerField())
        )
        .order_by("size", "colour")
    )
    return qs


def products(
    tenant: Tenant,
    *,
    search: str = "",
    category_id: str | None = None,
    active: bool = True,
    online: bool | None = None,
) -> QuerySet[Product]:
    """Products with variants, stock and photos: 3 queries however many products (no N+1)."""
    qs = (
        Product.objects.for_tenant(tenant)
        .filter(is_active=active)
        .select_related("category")
        .prefetch_related(
            Prefetch("variants", queryset=_variants_with_stock(tenant)),
            Prefetch("photos", queryset=ProductPhoto.objects.for_tenant(tenant)),
        )
    )
    if search:
        # Trigram-indexed "contains" on name and code; a scanned barcode finds its product too.
        # Fabric ("cotton") is matched too, unindexed: a shop has at most a few thousand designs.
        qs = qs.filter(
            Q(name__icontains=search)
            | Q(code__icontains=search)
            | Q(fabric__icontains=search)
            | Q(variants__barcode=search)
        ).distinct()
    if category_id:
        qs = qs.filter(category_id=category_id)
    if online is not None:
        qs = qs.filter(show_online=online)
    return qs


def online_count(tenant: Tenant) -> int:
    """How many products the online catalog shows: chosen, and still on sale."""
    return Product.objects.for_tenant(tenant).filter(show_online=True, is_active=True).count()


def public_products(tenant: Tenant) -> QuerySet[Product]:
    """What the public catalog may show: chosen, on sale, newest first, with the sizes and colours
    still sold, their stock and photos (4 queries however many). The caller checks the catalog is
    on, and passes on only public fields (catalog/shop.py)."""
    return (
        Product.objects.for_tenant(tenant)
        .filter(show_online=True, is_active=True)
        .select_related("category")
        .prefetch_related(
            Prefetch("variants", queryset=_variants_with_stock(tenant).filter(is_active=True)),
            Prefetch("photos", queryset=ProductPhoto.objects.for_tenant(tenant)),
        )
        .order_by("-created_at", "-id")
    )


def option_order(tenant: Tenant) -> dict[tuple[str, str], tuple[int, str]]:
    """(kind, value) → (sort order, colour hex), so sizes read S, M, L and colours get a swatch."""
    return {
        (o.kind, o.value): (o.sort_order, o.hex)
        for o in OptionValue.objects.for_tenant(tenant).only("kind", "value", "sort_order", "hex")
    }


def product(tenant: Tenant, product_id: str) -> Product | None:
    """One product (active or not) with its variants and stock, or None if not in this shop."""
    found: Product | None = (
        Product.objects.for_tenant(tenant)
        .select_related("category")
        .prefetch_related(
            Prefetch("variants", queryset=_variants_with_stock(tenant)),
            Prefetch("photos", queryset=ProductPhoto.objects.for_tenant(tenant)),
        )
        .filter(pk=product_id)
        .first()
    )
    return found


def variant_with_stock(tenant: Tenant, variant_id: str) -> Variant | None:
    found: Variant | None = _variants_with_stock(tenant).filter(pk=variant_id).first()
    return found


def movements(tenant: Tenant, variant_id: str) -> QuerySet[StockMovement]:
    """The ledger for one variant, newest first (plan §12.7.5 movement timeline). A correction by
    hand carries its reason code and note, so the UI can say it in the reader's language."""
    # Compared as text: source_id is text, and is empty for movements with no source document.
    adjustment = (
        StockAdjustment.objects.for_tenant(tenant)
        .annotate(id_text=Cast("id", output_field=CharField()))
        .filter(id_text=OuterRef("source_id"))
    )
    found: QuerySet[StockMovement] = (
        StockMovement.objects.for_tenant(tenant)
        .filter(variant_id=variant_id)
        .annotate(
            adjustment_reason=Subquery(adjustment.values("reason")[:1]),
            adjustment_note=Subquery(adjustment.values("note")[:1]),
        )
        .order_by("-occurred_at", "-id")
    )
    return found


def price_changes(tenant: Tenant, variant_id: str) -> QuerySet[PriceChange]:
    """One variant's price history, newest first, with who changed it (one query)."""
    return (
        PriceChange.objects.for_tenant(tenant)
        .filter(variant_id=variant_id)
        .select_related("created_by")
        .order_by("-created_at", "-id")
    )


def photo(tenant: Tenant, photo_id: str) -> ProductPhoto | None:
    found: ProductPhoto | None = ProductPhoto.objects.for_tenant(tenant).filter(pk=photo_id).first()
    return found
