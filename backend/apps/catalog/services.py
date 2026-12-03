"""Writing the catalog (plan §11: all writes in services, in transactions)."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import IO, Any

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db import IntegrityError, transaction
from django.utils import timezone
from uuid_utils.compat import uuid7

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.core.problems import ProblemError
from apps.inventory.models import StockMovement
from apps.inventory.services import default_outlet, record_movement
from apps.tenancy.models import Tenant

from .models import (
    BarcodeSequence,
    Category,
    OptionValue,
    PriceChange,
    Product,
    ProductPhoto,
    Variant,
)
from .photos import prepare_photo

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
    fabric: str = ""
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
                fabric=data.fabric.strip(),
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
    # The audit log is the one place the owner reviews sensitive changes (plan §9).
    record(
        tenant=tenant,
        actor=user,
        action=AuditLog.Action.PRICE_CHANGED,
        object_type="variant",
        object_id=str(locked.pk),
        old_price_npr=locked.price_npr,
        new_price_npr=new_price_npr,
        reason=reason,
    )
    locked.price_npr = new_price_npr
    locked.save(update_fields=["price_npr", "updated_at"])
    return locked


def _unique[T](create: Callable[[], T], what: str) -> T:
    """Run a create; a unique-constraint clash becomes 409 already_exists (not a 500)."""
    try:
        with transaction.atomic():
            return create()
    except IntegrityError as exc:
        raise ProblemError(
            status_code=409, code="already_exists", title=f"{what} already exists"
        ) from exc


def create_category(*, tenant: Tenant, user: User | None, name: str, name_ne: str = "") -> Category:
    category: Category = _unique(
        lambda: Category.objects.create(
            tenant=tenant, created_by=user, name=name.strip(), name_ne=name_ne.strip()
        ),
        f"Category {name}",
    )
    return category


def create_option(
    *, tenant: Tenant, user: User | None, kind: str, value: str, hex_colour: str = ""
) -> OptionValue:
    """A new size or colour for the shop; it goes to the end of the list."""
    last = OptionValue.objects.for_tenant(tenant).filter(kind=kind).order_by("-sort_order").first()
    option: OptionValue = _unique(
        lambda: OptionValue.objects.create(
            tenant=tenant,
            created_by=user,
            kind=kind,
            value=value.strip(),
            hex=hex_colour,
            sort_order=(last.sort_order + 1) if last else 0,
        ),
        f"{kind.title()} {value}",
    )
    return option


PRODUCT_EDITABLE = {
    "name",
    "name_ne",
    "category",
    "description",
    "fabric",
    "is_active",
    "show_online",
}


@transaction.atomic
def update_product(*, tenant: Tenant, product: Product, changes: dict[str, Any]) -> Product:
    """Edit product details. The design code is fixed once created (printed on tags and bills)."""
    unknown = set(changes) - PRODUCT_EDITABLE
    if unknown:
        raise ProblemError(
            status_code=400, code="validation_error", title=f"Cannot change {unknown}"
        )
    for name, value in changes.items():
        setattr(product, name, value.strip() if isinstance(value, str) else value)
    product.save(update_fields=[*changes, "updated_at"])
    return product


@transaction.atomic
def update_variant(
    *,
    tenant: Tenant,
    user: User | None,
    variant: Variant,
    price_npr: int | None = None,
    price_reason: str = "",
    cost_npr: int | None = None,
    low_stock_level: int | None = None,
    is_active: bool | None = None,
) -> Variant:
    if price_npr is not None:
        variant = change_price(
            tenant=tenant, user=user, variant=variant, new_price_npr=price_npr, reason=price_reason
        )
    fields: dict[str, Any] = {
        "cost_npr": cost_npr,
        "low_stock_level": low_stock_level,
        "is_active": is_active,
    }
    changed = {k: v for k, v in fields.items() if v is not None}
    if changed:
        for name, value in changed.items():
            setattr(variant, name, value)
        variant.save(update_fields=[*changed, "updated_at"])
    return variant


MAX_PHOTOS_PER_PRODUCT = 20  # protects the server's disk; a design rarely needs more than a few


def add_photo(
    *,
    tenant: Tenant,
    user: User | None,
    product: Product,
    upload: IO[bytes],
    size: int,
    colour: str = "",
) -> ProductPhoto:
    """Add a photo of the product, of one of its colours or of all colours ('')."""
    colours = set(
        Variant.objects.for_tenant(tenant).filter(product=product).values_list("colour", flat=True)
    )
    if colour and colour not in colours:
        raise ProblemError(
            status_code=400,
            code="validation_error",
            title=f"{colour} is not a colour of this product",
        )
    existing = ProductPhoto.objects.for_tenant(tenant).filter(product=product)
    if existing.count() >= MAX_PHOTOS_PER_PRODUCT:
        raise ProblemError(
            status_code=409, code="too_many_photos", title="This product has 20 photos already"
        )
    prepared = prepare_photo(upload, size)

    # One folder per shop and product. Names are random (UUIDv7), so one photo's URL does not
    # reveal another's.
    stem = f"tenants/{tenant.pk}/products/{product.pk}/{uuid7()}"
    image = default_storage.save(f"{stem}.webp", ContentFile(prepared.image))
    thumb = default_storage.save(f"{stem}-thumb.webp", ContentFile(prepared.thumb))
    last = existing.order_by("-sort_order").first()
    try:
        with transaction.atomic():
            photo: ProductPhoto = ProductPhoto.objects.create(
                tenant=tenant,
                created_by=user,
                product=product,
                colour=colour,
                image=image,
                thumb=thumb,
                width=prepared.width,
                height=prepared.height,
                sort_order=(last.sort_order + 1) if last else 0,
            )
            _touch(tenant, product.pk)
    except Exception:
        _delete_files(image, thumb)  # the row was not saved, so the files must go too
        raise
    return photo


def _touch(tenant: Tenant, product_id: Any) -> None:
    """A photo change is a product change for counters: their next pull sees the new cover."""
    Product.objects.for_tenant(tenant).filter(pk=product_id).update(updated_at=timezone.now())


def _delete_files(*names: str) -> None:
    for name in names:
        default_storage.delete(name)


@transaction.atomic
def delete_photo(*, tenant: Tenant, photo: ProductPhoto) -> None:
    """Remove a photo. Its files go only once the database change is committed."""
    names = (photo.image, photo.thumb)
    ProductPhoto.objects.for_tenant(tenant).filter(pk=photo.pk).delete()
    _touch(tenant, photo.product_id)
    transaction.on_commit(lambda: _delete_files(*names))
