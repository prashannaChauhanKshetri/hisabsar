"""Writing the catalog (plan §11: all writes in services, in transactions)."""

import re
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import IO, Any, Literal
from uuid import UUID

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db import IntegrityError, transaction
from django.db.models.functions import Lower
from django.utils import timezone
from uuid_utils.compat import uuid7

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.core.problems import ProblemError
from apps.inventory.models import StockMovement
from apps.inventory.services import MovementLine, default_outlet, record_movement, record_movements
from apps.tenancy.models import Tenant

from .import_file import REQUIRED, Cell, Column, ParsedFile
from .models import (
    BarcodeSequence,
    Category,
    ImportBatch,
    OptionValue,
    PriceChange,
    Product,
    ProductPhoto,
    Variant,
)
from .online import CatalogSettings, catalog_settings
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


def next_barcodes(
    tenant: Tenant, count: int, also_taken: frozenset[str] = frozenset()
) -> list[str]:
    """Reserve `count` new barcodes for this shop. Locks the shop's counter row, so two devices
    creating products at the same moment can never get the same number.

    Numbers already on a variant (a tag printed before Hisabsar, imported in 1G) or in `also_taken`
    are skipped, so a kept barcode is never handed out again.
    """
    sequence, _ = (
        BarcodeSequence.objects.for_tenant(tenant).select_for_update().get_or_create(tenant=tenant)
    )
    found: list[str] = []
    while len(found) < count:
        first = sequence.last_value + 1
        sequence.last_value += count - len(found)
        candidates = [str(BARCODE_BASE + n) for n in range(first, sequence.last_value + 1)]
        taken = set(
            Variant.objects.for_tenant(tenant)
            .filter(barcode__in=candidates)
            .values_list("barcode", flat=True)
        )
        found += [c for c in candidates if c not in taken and c not in also_taken]
    sequence.save(update_fields=["last_value", "updated_at"])
    return found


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


AUTO_CODE = re.compile(r"^D-(\d+)$")


def next_design_code(tenant: Tenant) -> str:
    """The shop's next free automatic design code: D-0001, D-0002… For a shop that does not name
    its designs. Locks the shop row, so two devices adding a product at once get different codes."""
    Tenant.objects.select_for_update().filter(pk=tenant.pk).first()
    used = (
        Product.objects.for_tenant(tenant)
        .filter(code__startswith="D-")
        .values_list("code", flat=True)
    )
    numbers = [int(m.group(1)) for code in used if (m := AUTO_CODE.match(code))]
    return f"D-{max(numbers, default=0) + 1:04d}"


@transaction.atomic
def create_product(*, tenant: Tenant, user: User | None, data: ProductInput) -> Product:
    """A product with all its variants (size x colour), each with a new barcode. No code given:
    the shop's next automatic one (`next_design_code`)."""
    _check_variants(data.variants)
    code = data.code.strip() or next_design_code(tenant)
    try:
        with transaction.atomic():  # savepoint: a duplicate code must not poison the transaction
            product: Product = Product.objects.create(
                tenant=tenant,
                created_by=user,
                category=data.category,
                name=data.name.strip(),
                name_ne=data.name_ne.strip(),
                code=code,
                description=data.description,
                fabric=data.fabric.strip(),
                show_online=data.show_online,
            )
    except IntegrityError as exc:
        raise ProblemError(
            status_code=409, code="product_code_taken", title=f"Code {code} is already used"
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
    "tiktok_url",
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


# Importing products from a file (1G). The owner's decisions: one row per size and colour (I2);
# a design code that exists gets only its new sizes and colours (I1); an optional Barcode column
# keeps tags already printed (I3); new categories, sizes and colours are created (I4).

ImportProblemCode = Literal[
    "missing_column",  # the header has no such column
    "required",
    "not_whole_number",
    "negative",
    "too_large",
    "too_long",
    "not_same_as_row",  # differs from the design's first row (other_row)
    "listed_twice",  # this size and colour, again (other_row)
    "barcode_not_digits",
    "barcode_listed_twice",
    "barcode_taken",  # already on another item in the shop
]
IMPORT_PROBLEM_CODES: tuple[ImportProblemCode, ...] = ImportProblemCode.__args__  # type: ignore[attr-defined]

_LENGTHS: dict[Column, int] = {
    "code": 20,
    "name": 120,
    "name_ne": 120,
    "category": 80,
    "fabric": 60,
    "size": 40,
    "colour": 40,
    "barcode": 20,
}
_MAX: dict[Column, int] = {"price": 10_000_000, "cost": 10_000_000, "stock": 100_000}
_NEPALI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
_MONEY_WORDS = re.compile(r"npr|rs\.?|रु\.?|[,\s]", re.IGNORECASE)


@dataclass(frozen=True)
class ImportProblem:
    row: int
    column: Column
    code: ImportProblemCode
    other_row: int | None = None


@dataclass(frozen=True)
class ImportLine:
    """One size and colour from the file, checked, with the names as they will be saved."""

    row: int
    code: str
    name: str
    size: str
    colour: str
    price_npr: int
    cost_npr: int | None
    stock: int
    barcode: str  # "" = Hisabsar makes one
    exists: bool  # the product already has this size and colour: left as it is (I1)


@dataclass
class _Design:
    """A design code's product fields, from its first row."""

    row: int
    name: str
    name_ne: str
    category: str
    fabric: str


@dataclass(frozen=True)
class ImportPlan:
    rows: int
    lines: list[ImportLine]
    problems: list[ImportProblem]
    ignored_columns: list[str]
    new_products: int
    existing_products: int
    new_categories: list[str]
    new_sizes: list[str]
    new_colours: list[str]
    designs: dict[str, _Design] = field(repr=False)

    @property
    def new_lines(self) -> list[ImportLine]:
        return [line for line in self.lines if not line.exists]

    @property
    def stock_units(self) -> int:
        return sum(line.stock for line in self.new_lines)


def _text(cell: Cell) -> str:
    if cell is None:
        return ""
    if isinstance(cell, float) and cell.is_integer():
        return str(int(cell))  # Excel keeps "12" typed in a cell as 12.0
    return str(cell).strip()


def _whole(cell: Cell) -> int | ImportProblemCode | None:
    """A whole number of rupees or pieces; None when empty; else the problem with it."""
    if cell is None:
        return None
    if isinstance(cell, float):
        if not cell.is_integer():
            return "not_whole_number"
        cell = int(cell)
    if isinstance(cell, int):
        return "negative" if cell < 0 else cell
    text = _MONEY_WORDS.sub("", cell.translate(_NEPALI_DIGITS))
    if not text:
        return None
    match = re.fullmatch(r"(-?)(\d+)(?:\.0+)?", text)
    if match is None:
        return "not_whole_number"
    return "negative" if match.group(1) and int(match.group(2)) else int(match.group(2))


class _Canon:
    """Names that already exist keep their spelling; "maroon" in the file is the shop's "Maroon"."""

    def __init__(self, existing: list[str]) -> None:
        self._known = {name.casefold(): name for name in existing}
        self.new: list[str] = []

    def __call__(self, name: str) -> str:
        if not name:
            return ""
        key = name.casefold()
        if key not in self._known:
            self._known[key] = name
            self.new.append(name)
        return self._known[key]


def plan_import(tenant: Tenant, parsed: ParsedFile) -> ImportPlan:
    """What a file would do, and every problem in it, without saving anything. A fixed number of
    queries, however long the file."""
    problems: list[ImportProblem] = [
        ImportProblem(row=1, column=column, code="missing_column")
        for column in REQUIRED
        if column not in parsed.columns
    ]
    if problems:
        return ImportPlan(
            rows=len(parsed.rows),
            lines=[],
            problems=problems,
            ignored_columns=parsed.ignored,
            new_products=0,
            existing_products=0,
            new_categories=[],
            new_sizes=[],
            new_colours=[],
            designs={},
        )

    codes = {_text(row.cells.get("code")).casefold() for row in parsed.rows} - {""}
    products = _products_by_code(tenant, codes)
    existing_variants = {
        (v.product_id, v.size.casefold(), v.colour.casefold())
        for v in Variant.objects.for_tenant(tenant).filter(product__in=products.values())
    }
    categories = _Canon(list(Category.objects.for_tenant(tenant).values_list("name", flat=True)))
    options = OptionValue.objects.for_tenant(tenant).values_list("kind", "value")
    sizes = _Canon([v for k, v in options if k == OptionValue.Kind.SIZE])
    colours = _Canon([v for k, v in options if k == OptionValue.Kind.COLOUR])
    file_barcodes = {_text(row.cells.get("barcode")) for row in parsed.rows} - {""}
    taken = set(
        Variant.objects.for_tenant(tenant)
        .filter(barcode__in=file_barcodes)
        .values_list("barcode", flat=True)
    )

    designs: dict[str, _Design] = {}
    seen_variants: dict[tuple[str, str, str], int] = {}
    seen_barcodes: dict[str, int] = {}
    lines: list[ImportLine] = []
    for row in parsed.rows:
        before = len(problems)

        def problem(column: Column, code: ImportProblemCode, other: int | None = None) -> None:
            problems.append(ImportProblem(row.number, column, code, other))  # noqa: B023

        text: dict[Column, str] = {}
        for column, limit in _LENGTHS.items():
            text[column] = _text(row.cells.get(column))
            if len(text[column]) > limit:
                problem(column, "too_long")
        numbers: dict[Column, int | None] = {}
        for column, top in _MAX.items():
            value = _whole(row.cells.get(column))
            if isinstance(value, str):
                problem(column, value)
                value = None
            elif value is not None and value > top:
                problem(column, "too_large")
                value = None
            numbers[column] = value
        if not text["code"]:
            problem("code", "required")
        if numbers["price"] is None and not any(p.column == "price" for p in problems[before:]):
            problem("price", "required")

        key = text["code"].casefold()
        design = designs.get(key)
        if design is None and text["code"]:
            if not text["name"]:
                problem("name", "required")
            design = designs[key] = _Design(
                row=row.number,
                name=text["name"],
                name_ne=text["name_ne"],
                category=categories(text["category"]),
                fabric=text["fabric"],
            )
        elif design is not None:
            # Later rows may leave the product's fields empty; if filled, they must agree.
            same: tuple[tuple[Column, str], ...] = (
                ("name", design.name),
                ("name_ne", design.name_ne),
                ("category", design.category),
                ("fabric", design.fabric),
            )
            for column, first in same:
                given = text[column]
                if given and given.casefold() != first.casefold():
                    problem(column, "not_same_as_row", design.row)

        size, colour = sizes(text["size"]), colours(text["colour"])
        variant_key = (key, size.casefold(), colour.casefold())
        if key and variant_key in seen_variants:
            problem("size", "listed_twice", seen_variants[variant_key])
        elif key:
            seen_variants[variant_key] = row.number
        product = products.get(key)
        exists = (
            product is not None
            and (
                product.pk,
                size.casefold(),
                colour.casefold(),
            )
            in existing_variants
        )

        barcode = text["barcode"]
        if barcode and not exists:
            if not barcode.isdigit():
                problem("barcode", "barcode_not_digits")
            elif barcode in seen_barcodes:
                problem("barcode", "barcode_listed_twice", seen_barcodes[barcode])
            elif barcode in taken:
                problem("barcode", "barcode_taken")
            seen_barcodes.setdefault(barcode, row.number)

        if len(problems) == before and design is not None and numbers["price"] is not None:
            lines.append(
                ImportLine(
                    row=row.number,
                    code=products[key].code if key in products else text["code"],
                    name=products[key].name if key in products else design.name,
                    size=size,
                    colour=colour,
                    price_npr=numbers["price"],
                    cost_npr=numbers["cost"],
                    stock=numbers["stock"] or 0,
                    barcode="" if exists else barcode,
                    exists=exists,
                )
            )

    new_codes = {key for key in designs if key not in products}
    used_categories = {designs[key].category for key in new_codes}
    used = {(line.size, line.colour) for line in lines if not line.exists}
    return ImportPlan(
        rows=len(parsed.rows),
        lines=lines,
        problems=problems,
        ignored_columns=parsed.ignored,
        new_products=len(new_codes),
        existing_products=len(designs) - len(new_codes),
        # Only what this file would really create (a category of an existing product is not).
        new_categories=[c for c in categories.new if c in used_categories],
        new_sizes=[s for s in sizes.new if any(s == u[0] for u in used)],
        new_colours=[c for c in colours.new if any(c == u[1] for u in used)],
        designs=designs,
    )


def _products_by_code(tenant: Tenant, codes: set[str]) -> dict[str, Product]:
    """The shop's products with these design codes, whatever their case ("a-12" is "A-12")."""
    found = (
        Product.objects.for_tenant(tenant)
        .annotate(key=Lower("code"))
        .filter(key__in={code.lower() for code in codes})
    )
    return {p.code.casefold(): p for p in found}


@dataclass(frozen=True)
class ImportIn:
    client_uuid: UUID
    file_name: str
    sha256: str


@transaction.atomic
def import_products(
    *, tenant: Tenant, user: User, parsed: ParsedFile, data: ImportIn
) -> ImportBatch:
    """Save everything the file adds, or nothing (A15). Sent again, it returns the first import."""
    done: ImportBatch | None = (
        ImportBatch.objects.for_tenant(tenant).filter(client_uuid=data.client_uuid).first()
    )
    if done is not None:
        return done
    # One import or product edit at a time per shop: the plan below must still hold when saved.
    BarcodeSequence.objects.for_tenant(tenant).select_for_update().get_or_create(tenant=tenant)
    plan = plan_import(tenant, parsed)
    if plan.problems:
        raise ProblemError(
            status_code=400,
            code="import_has_problems",
            title="The file has problems; look at the preview again",
        )

    new_lines = plan.new_lines
    new_codes = {line.code.casefold() for line in new_lines}
    existing = _products_by_code(tenant, set(plan.designs))
    _create_names(tenant, user, plan)
    categories = {c.name: c for c in Category.objects.for_tenant(tenant)}
    created = Product.objects.bulk_create(
        Product(
            tenant=tenant,
            created_by=user,
            code=next(line.code for line in new_lines if line.code.casefold() == key),
            name=design.name,
            name_ne=design.name_ne,
            category=categories.get(design.category),
            fabric=design.fabric,
        )
        for key, design in plan.designs.items()
        if key not in existing and key in new_codes
    )
    products = {**existing, **{p.code.casefold(): p for p in created}}

    kept = frozenset(line.barcode for line in new_lines if line.barcode)
    made = iter(next_barcodes(tenant, sum(1 for line in new_lines if not line.barcode), kept))
    variants = Variant.objects.bulk_create(
        Variant(
            tenant=tenant,
            created_by=user,
            product=products[line.code.casefold()],
            size=line.size,
            colour=line.colour,
            barcode=line.barcode or next(made),
            price_npr=line.price_npr,
            cost_npr=line.cost_npr,
        )
        for line in new_lines
    )
    # Counters pull products by updated_at: one that only gained sizes must be pulled again.
    grown = {products[line.code.casefold()].pk for line in new_lines} - {p.pk for p in created}
    Product.objects.for_tenant(tenant).filter(pk__in=grown).update(updated_at=timezone.now())

    batch: ImportBatch = ImportBatch.objects.create(
        tenant=tenant,
        created_by=user,
        client_uuid=data.client_uuid,
        file_name=data.file_name[:200],
        sha256=data.sha256,
        rows=plan.rows,
        products=len(created),
        variants=len(variants),
        stock_units=plan.stock_units,
    )
    stocked = [
        MovementLine(variant, line.stock, line.cost_npr)
        for variant, line in zip(variants, new_lines, strict=True)
        if line.stock
    ]
    if stocked:
        record_movements(
            tenant=tenant,
            user=user,
            outlet=default_outlet(tenant),
            lines=stocked,
            kind=StockMovement.Kind.OPENING,
            source=batch,
            occurred_at=timezone.now(),
        )
    record(
        tenant=tenant,
        actor=user,
        action=AuditLog.Action.PRODUCTS_IMPORTED,
        object_type="ImportBatch",
        object_id=str(batch.pk),
        file_name=batch.file_name,
        products=batch.products,
        variants=batch.variants,
        stock_units=batch.stock_units,
    )
    return batch


def _create_names(tenant: Tenant, user: User, plan: ImportPlan) -> None:
    """The categories, sizes and colours the file brings (I4), sizes and colours at the end."""
    Category.objects.bulk_create(
        Category(tenant=tenant, created_by=user, name=name) for name in plan.new_categories
    )
    last: dict[str, int] = {
        kind: OptionValue.objects.for_tenant(tenant)
        .filter(kind=kind)
        .order_by("-sort_order")
        .values_list("sort_order", flat=True)
        .first()
        or 0
        for kind in (OptionValue.Kind.SIZE, OptionValue.Kind.COLOUR)
    }
    OptionValue.objects.bulk_create(
        OptionValue(
            tenant=tenant,
            created_by=user,
            kind=kind,
            value=value,
            sort_order=last[kind] + 1 + i,
        )
        for kind, values in (
            (OptionValue.Kind.SIZE, plan.new_sizes),
            (OptionValue.Kind.COLOUR, plan.new_colours),
        )
        for i, value in enumerate(values)
    )


# --- The online catalog's settings (Phase 4) ---

CATALOG_SETTING_KEYS = {
    "on": "catalog_on",
    "prices": "catalog_prices",
    "whatsapp": "catalog_whatsapp",
    "tiktok": "catalog_tiktok",
}


@transaction.atomic
def update_catalog_settings(
    *, tenant: Tenant, user: User, changes: dict[str, Any]
) -> CatalogSettings:
    """Change the online catalog's settings. `changes` holds only what was sent, already checked
    (on, prices, whatsapp as ten digits or "", tiktok as an https TikTok link or "")."""
    unknown = set(changes) - set(CATALOG_SETTING_KEYS)
    assert not unknown, unknown  # noqa: S101 (the serializer only passes known fields)
    shop: Tenant = Tenant.objects.select_for_update().get(pk=tenant.pk)
    current = catalog_settings(shop)
    changed = sorted(k for k, v in changes.items() if v != getattr(current, k))
    if not changed:
        return current
    shop.settings = {
        **(shop.settings or {}),
        **{CATALOG_SETTING_KEYS[k]: changes[k] for k in changed},
    }
    shop.save(update_fields=["settings", "updated_at"])
    record(
        tenant=shop,
        actor=user,
        action=AuditLog.Action.CATALOG_SETTINGS_UPDATED,
        fields=changed,
    )
    return catalog_settings(shop)
