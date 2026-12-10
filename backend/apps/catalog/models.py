"""What the shop sells (plan §7.2 catalog): categories, products, and their variants.

A *variant* is one sellable item: product x size x colour, with its own barcode, price and stock.
Money is whole rupees (`*_npr`, ADR 0009).
"""

from typing import ClassVar

from django.core.validators import RegexValidator
from django.db import models
from django.db.models import Q

from apps.tenancy.models import TenantModel


class Category(TenantModel):
    name = models.CharField(max_length=80)
    name_ne = models.CharField(max_length=80, blank=True)
    parent = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.PROTECT, related_name="children"
    )
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering: ClassVar = ["sort_order", "name"]
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["tenant", "name"], name="category_name_unique")
        ]

    def __str__(self) -> str:
        return self.name


class OptionValue(TenantModel):
    """The shop's sizes (S, M, L…) and colours (Maroon…), in display order.

    One table instead of the plan's attribute + attribute_value pair: the grid editor only needs
    "which sizes and colours exist, in what order, and what a colour looks like".
    """

    class Kind(models.TextChoices):
        SIZE = "size"
        COLOUR = "colour"

    kind = models.CharField(max_length=10, choices=Kind.choices)
    value = models.CharField(max_length=40)
    hex = models.CharField(
        max_length=7,
        blank=True,
        validators=[RegexValidator(r"^#[0-9A-Fa-f]{6}$", "Use #RRGGBB")],
        help_text="Colour swatch (colours only)",
    )
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering: ClassVar = ["kind", "sort_order", "value"]
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["tenant", "kind", "value"], name="option_unique")
        ]

    def __str__(self) -> str:
        return f"{self.kind}: {self.value}"


class Product(TenantModel):
    category = models.ForeignKey(
        Category, null=True, blank=True, on_delete=models.PROTECT, related_name="products"
    )
    name = models.CharField(max_length=120)
    name_ne = models.CharField(max_length=120, blank=True)
    code = models.CharField(max_length=20, help_text="The shop's design code, e.g. A-12")
    description = models.TextField(blank=True)
    # What the cloth is (cotton, georgette, lawn…): one per design, the same for every size and
    # colour. Free text; the editor suggests common fabrics so spellings stay consistent.
    fabric = models.CharField(max_length=60, blank=True, default="", db_default="")
    is_active = models.BooleanField(default=True)  # soft delete (plan §7.1)
    show_online = models.BooleanField(default=False)
    # A TikTok video of this design, linked from the online catalog (Phase 4, Q34). Empty if none.
    tiktok_url = models.CharField(max_length=300, blank=True, default="", db_default="")

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["tenant", "code"], name="product_code_unique")
        ]
        indexes: ClassVar = [models.Index(fields=["tenant", "updated_at", "id"])]  # sync cursor

    def __str__(self) -> str:
        return f"{self.code} {self.name}"


class Variant(TenantModel):
    product = models.ForeignKey(Product, on_delete=models.PROTECT, related_name="variants")
    # Size and colour are stored as text, so a bill always shows what was sold even if the
    # shop later renames an option. '' means "no size" / "no colour" (single-variant products).
    size = models.CharField(max_length=40, blank=True)
    colour = models.CharField(max_length=40, blank=True)
    barcode = models.CharField(max_length=20, help_text="Code 128, digits only (A4)")
    price_npr = models.BigIntegerField()
    cost_npr = models.BigIntegerField(null=True, blank=True, help_text="Unknown if empty")
    low_stock_level = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["tenant", "product", "size", "colour"], name="variant_unique"
            ),
            models.UniqueConstraint(fields=["tenant", "barcode"], name="barcode_unique"),
            models.CheckConstraint(condition=Q(price_npr__gte=0), name="price_not_negative"),
            models.CheckConstraint(
                condition=Q(cost_npr__isnull=True) | Q(cost_npr__gte=0), name="cost_not_negative"
            ),
        ]
        indexes: ClassVar = [models.Index(fields=["tenant", "updated_at", "id"])]  # sync cursor

    def __str__(self) -> str:
        return f"{self.product_id} {self.size} {self.colour}".strip()


class PriceChange(TenantModel):
    """Every price change, kept forever (append-only; plan §7.2 price_change)."""

    variant = models.ForeignKey(Variant, on_delete=models.PROTECT, related_name="price_changes")
    old_price_npr = models.BigIntegerField()
    new_price_npr = models.BigIntegerField()
    reason = models.CharField(max_length=200, blank=True)

    def __str__(self) -> str:
        return f"{self.old_price_npr} → {self.new_price_npr}"


class ProductPhoto(TenantModel):
    """A photo of a product, of one colour or of all (plan §12.7.4: photos per colour).

    Kept as two WebP files made on upload (P5): `image` (long side up to 1600 px) for the product
    page and `thumb` (400 px) for lists and Sell tiles. The fields hold storage names, so moving
    from the local disk to Cloudflare R2 changes settings, not data.
    """

    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="photos")
    colour = models.CharField(max_length=40, blank=True, help_text="'' = all colours")
    image = models.CharField(max_length=200)
    thumb = models.CharField(max_length=200)
    width = models.PositiveIntegerField()
    height = models.PositiveIntegerField()
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering: ClassVar = ["sort_order", "id"]

    def __str__(self) -> str:
        return self.image


class BarcodeSequence(TenantModel):
    """The shop's last barcode number. One row per shop, locked while a barcode is taken."""

    last_value = models.BigIntegerField(default=0)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["tenant"], name="one_barcode_sequence_per_shop")
        ]

    def __str__(self) -> str:
        return str(self.last_value)


class ImportBatch(TenantModel):
    """One product file imported (1G). Append-only.

    Its `client_uuid` makes sending the import again safe, and it is the source of the opening
    stock the file brought, so the stock history can say where that stock came from.
    """

    client_uuid = models.UUIDField(help_text="Made by the browser; the idempotency key")
    file_name = models.CharField(max_length=200)
    sha256 = models.CharField(max_length=64, help_text="Of the file, to recognise it later")
    rows = models.PositiveIntegerField()
    products = models.PositiveIntegerField(help_text="New products")
    variants = models.PositiveIntegerField(help_text="New sizes and colours")
    stock_units = models.PositiveIntegerField(help_text="Opening stock, in pieces")

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["tenant", "client_uuid"], name="import_client_uuid")
        ]

    def __str__(self) -> str:
        return self.file_name
