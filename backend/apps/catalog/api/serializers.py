"""Catalog on the wire. camelCase names, whole-rupee amounts (`…Npr`, ADR 0009)."""

from typing import Any

from django.core.files.storage import default_storage
from rest_framework import serializers

from apps.inventory.models import StockAdjustment, StockMovement

from ..models import OptionValue

MAX_VARIANTS_PER_REQUEST = 200  # e.g. 8 sizes x 25 colours; bigger grids are surely a mistake


class OptionSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField(read_only=True)
    kind = serializers.ChoiceField(choices=OptionValue.Kind.choices)
    value = serializers.CharField(max_length=40)
    hex = serializers.RegexField(r"^#[0-9A-Fa-f]{6}$", required=False, allow_blank=True)
    sortOrder = serializers.IntegerField(source="sort_order", read_only=True)


class CategorySerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField(read_only=True)
    name = serializers.CharField(max_length=80)
    nameNe = serializers.CharField(
        source="name_ne", max_length=80, required=False, allow_blank=True
    )


class VariantSerializer(serializers.Serializer[Any]):
    """`costNpr` is left out for roles without cost_price.view (context["show_cost"])."""

    id = serializers.UUIDField()
    size = serializers.CharField()
    colour = serializers.CharField()
    barcode = serializers.CharField()
    priceNpr = serializers.IntegerField(source="price_npr")
    costNpr = serializers.IntegerField(source="cost_npr", allow_null=True, required=False)
    lowStockLevel = serializers.IntegerField(source="low_stock_level")
    isActive = serializers.BooleanField(source="is_active")
    onHand = serializers.IntegerField(source="on_hand")

    def to_representation(self, instance: Any) -> dict[str, Any]:
        data: dict[str, Any] = super().to_representation(instance)
        if not self.context.get("show_cost", False):
            data.pop("costNpr", None)
        return data


class PhotoSerializer(serializers.Serializer[Any]):
    """URLs come from the storage: /media/... on the local disk, the R2 address once deployed."""

    id = serializers.UUIDField()
    colour = serializers.CharField()
    url = serializers.SerializerMethodField()
    thumbUrl = serializers.SerializerMethodField()
    width = serializers.IntegerField()
    height = serializers.IntegerField()

    def get_url(self, photo: Any) -> str:
        return str(default_storage.url(photo.image))

    def get_thumbUrl(self, photo: Any) -> str:  # camelCase is the wire name
        return str(default_storage.url(photo.thumb))


class PhotoUploadSerializer(serializers.Serializer[Any]):
    file = serializers.FileField()
    colour = serializers.CharField(max_length=40, required=False, allow_blank=True, default="")


class ProductSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    code = serializers.CharField()
    name = serializers.CharField()
    nameNe = serializers.CharField(source="name_ne")
    categoryId = serializers.UUIDField(source="category_id", allow_null=True)
    description = serializers.CharField()
    fabric = serializers.CharField(help_text="What the cloth is, e.g. Cotton; empty if not given")
    isActive = serializers.BooleanField(source="is_active")
    showOnline = serializers.BooleanField(source="show_online")
    variants = VariantSerializer(many=True)
    photos = PhotoSerializer(many=True)


class VariantInputSerializer(serializers.Serializer[Any]):
    size = serializers.CharField(max_length=40, required=False, allow_blank=True, default="")
    colour = serializers.CharField(max_length=40, required=False, allow_blank=True, default="")
    priceNpr = serializers.IntegerField(min_value=0, max_value=10_000_000)
    costNpr = serializers.IntegerField(
        min_value=0, max_value=10_000_000, required=False, allow_null=True, default=None
    )
    openingQty = serializers.IntegerField(min_value=0, max_value=100_000, required=False, default=0)


class ProductCreateSerializer(serializers.Serializer[Any]):
    code = serializers.CharField(max_length=20)
    name = serializers.CharField(max_length=120)
    nameNe = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    categoryId = serializers.UUIDField(required=False, allow_null=True, default=None)
    description = serializers.CharField(required=False, allow_blank=True, default="")
    fabric = serializers.CharField(max_length=60, required=False, allow_blank=True, default="")
    showOnline = serializers.BooleanField(required=False, default=False)
    variants: serializers.ListSerializer[Any] = serializers.ListSerializer(
        child=VariantInputSerializer(), min_length=1, max_length=MAX_VARIANTS_PER_REQUEST
    )


class ProductUpdateSerializer(serializers.Serializer[Any]):
    name = serializers.CharField(max_length=120, required=False)
    nameNe = serializers.CharField(max_length=120, required=False, allow_blank=True)
    categoryId = serializers.UUIDField(required=False, allow_null=True)
    description = serializers.CharField(required=False, allow_blank=True)
    fabric = serializers.CharField(max_length=60, required=False, allow_blank=True)
    isActive = serializers.BooleanField(required=False)
    showOnline = serializers.BooleanField(required=False)


class VariantsAddSerializer(serializers.Serializer[Any]):
    variants: serializers.ListSerializer[Any] = serializers.ListSerializer(
        child=VariantInputSerializer(), min_length=1, max_length=MAX_VARIANTS_PER_REQUEST
    )


class VariantUpdateSerializer(serializers.Serializer[Any]):
    priceNpr = serializers.IntegerField(min_value=0, max_value=10_000_000, required=False)
    priceReason = serializers.CharField(max_length=200, required=False, allow_blank=True)
    costNpr = serializers.IntegerField(min_value=0, max_value=10_000_000, required=False)
    lowStockLevel = serializers.IntegerField(min_value=0, required=False)
    isActive = serializers.BooleanField(required=False)


class MovementSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    kind = serializers.ChoiceField(
        choices=StockMovement.Kind.choices
    )  # an enum, so the UI can translate it
    qtyDelta = serializers.IntegerField(source="qty_delta")
    reason = serializers.CharField()
    sourceType = serializers.CharField(source="source_type")
    occurredAt = serializers.DateTimeField(source="occurred_at")
    adjustmentReason = serializers.ChoiceField(
        source="adjustment_reason",
        choices=StockAdjustment.Reason.choices,
        allow_null=True,
        help_text="For ADJUSTMENT: why, as a code the UI translates",
    )
    note = serializers.CharField(
        source="adjustment_note", allow_null=True, help_text="For ADJUSTMENT: what was written"
    )


class PriceChangeSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    oldPriceNpr = serializers.IntegerField(source="old_price_npr")
    newPriceNpr = serializers.IntegerField(source="new_price_npr")
    reason = serializers.CharField()
    changedBy = serializers.CharField(source="created_by.full_name", default="")
    changedAt = serializers.DateTimeField(source="created_at")


class PriceChangePageSerializer(serializers.Serializer[Any]):
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = PriceChangeSerializer(many=True)


class ProductPageSerializer(serializers.Serializer[Any]):
    """One page of products (cursor pagination: follow `next` until it is null)."""

    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = ProductSerializer(many=True)


class MovementPageSerializer(serializers.Serializer[Any]):
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = MovementSerializer(many=True)
