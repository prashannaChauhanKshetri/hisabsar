"""Writing the catalog (plan §11: all writes in services, in transactions)."""

from dataclasses import dataclass

from django.db import IntegrityError, transaction

from apps.accounts.models import User
from apps.core.problems import ProblemError
from apps.inventory.models import StockMovement
from apps.inventory.services import default_outlet, record_movement
from apps.tenancy.models import Tenant

from .models import BarcodeSequence, Category, PriceChange, Product, Variant

# Internal barcode range: Code 128, digits only (owner's answer A4). Digits because barcode scanners
# "type" into the computer: with a Nepali keyboard layout active, letters would arrive as other
# characters, digits do not. The leading 2 marks in-store numbers (as EAN does for its 2xx range).
BARCODE_BASE = 20_000_000


@dataclass(frozen=True)
class VariantInput:
    size: str = ""
    colour: str = ""
    price_npr: int = 0
    cost_npr: int | None = None
    opening_qty: int = 0  # recorded as an OPENING stock movement


@dataclass(frozen=True)
class ProductInput:
    name: str
    code: str
    variants: list[VariantInput]
    category: Category | None = None
    name_ne: str = ""
    description: str = ""
    show_online: bool = False


def next_barcodes(tenant: Tenant, count: int) -> list[str]:
    """Reserve `count` new barcodes for this shop. Locks the shop's counter row, so two devices
    creating products at the same moment can never get the same number."""
    sequence, _ = (
        BarcodeSequence.objects.for_tenant(tenant).select_for_update().get_or_create(tenant=tenant)
    )
    first = sequence.last_value + 1
    sequence.last_value += count
    sequence.save(update_fields=["last_value", "updated_at"])
    return [str(BARCODE_BASE + n) for n in range(first, first + count)]


def _check_variants(variants: list[VariantInput]) -> None:
    if not variants:
        raise ProblemError(
            status_code=400, code="validation_error", title="Add at least one variant"
        )
    seen: set[tuple[str, str]] = set()
    for v in variants:
        key = (v.size.strip(), v.colour.strip())
        if key in seen:
            raise ProblemError(
                status_code=409, code="variant_exists", title=f"{key[0]} {key[1]} is listed twice"
            )
        seen.add(key)
        if v.price_npr < 0 or (v.cost_npr is not None and v.cost_npr < 0) or v.opening_qty < 0:
            raise ProblemError(
                status_code=400,
                code="validation_error",
                title="Prices and quantities cannot be negative",
            )


@transaction.atomic
def create_product(*, tenant: Tenant, user: User | None, data: ProductInput) -> Product:
    """A product with all its variants (size x colour), each with a new barcode."""
    _check_variants(data.variants)
    try:
        with transaction.atomic():  # savepoint: a duplicate code must not poison the transaction
            product: Product = Product.objects.create(
                tenant=tenant,
                created_by=user,
                category=data.category,
                name=data.name.strip(),
                name_ne=data.name_ne.strip(),
                code=data.code.strip(),
                description=data.description,
                show_online=data.show_online,
            )
    except IntegrityError as exc:
        raise ProblemError(
            status_code=409, code="product_code_taken", title=f"Code {data.code} is already used"
        ) from exc

    _create_variants(tenant=tenant, user=user, product=product, variants=data.variants)
    return product


def _create_variants(
    *, tenant: Tenant, user: User | None, product: Product, variants: list[VariantInput]
) -> list[Variant]:
    barcodes = next_barcodes(tenant, len(variants))
    created = Variant.objects.bulk_create(
        [
            Variant(
                tenant=tenant,
                created_by=user,
                product=product,
                size=v.size.strip(),
                colour=v.colour.strip(),
                barcode=barcode,
                price_npr=v.price_npr,
                cost_npr=v.cost_npr,
            )
            for v, barcode in zip(variants, barcodes, strict=True)
        ]
    )
    # Opening stock typed into the grid becomes OPENING movements (P7: no import, notebook today).
    with_stock = [(v, item) for v, item in zip(created, variants, strict=True) if item.opening_qty]
    if with_stock:
        outlet = default_outlet(tenant)
        for variant, item in with_stock:
            record_movement(
                tenant=tenant,
                user=user,
                outlet=outlet,
                variant=variant,
                qty_delta=item.opening_qty,
                kind=StockMovement.Kind.OPENING,
                source=product,
                unit_cost_npr=item.cost_npr,
            )
    return created


@transaction.atomic
def add_variants(
    *, tenant: Tenant, user: User | None, product: Product, variants: list[VariantInput]
) -> list[Variant]:
    """New sizes or colours for an existing product (e.g. the design now also comes in Navy)."""
    _check_variants(variants)
    existing = set(
        Variant.objects.for_tenant(tenant).filter(product=product).values_list("size", "colour")
    )
    clash = [v for v in variants if (v.size.strip(), v.colour.strip()) in existing]
    if clash:
        raise ProblemError(
            status_code=409,
            code="variant_exists",
            title=f"{clash[0].size} {clash[0].colour} already exists",
        )
    return _create_variants(tenant=tenant, user=user, product=product, variants=variants)


@transaction.atomic
def change_price(
    *, tenant: Tenant, user: User | None, variant: Variant, new_price_npr: int, reason: str = ""
) -> Variant:
    """Change a selling price and keep the old one in the price history (append-only)."""
    if new_price_npr < 0:
        raise ProblemError(
            status_code=400, code="validation_error", title="Price cannot be negative"
        )
    locked: Variant = Variant.objects.for_tenant(tenant).select_for_update().get(pk=variant.pk)
    if locked.price_npr == new_price_npr:
        return locked
    PriceChange.objects.create(
        tenant=tenant,
        created_by=user,
        variant=locked,
        old_price_npr=locked.price_npr,
        new_price_npr=new_price_npr,
        reason=reason,
    )
    locked.price_npr = new_price_npr
    locked.save(update_fields=["price_npr", "updated_at"])
    return locked
