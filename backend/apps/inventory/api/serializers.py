from typing import Any

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from ..models import StockAdjustment
from ..selectors import STOCK_FILTERS
from ..services import MAX_ADJUST_QTY

MAX_COUNT_LINES = 2000
MAX_COUNTED = 100_000


class StockQuerySerializer(serializers.Serializer[Any]):
    search = serializers.CharField(required=False, allow_blank=True, max_length=100)
    categoryId = serializers.UUIDField(required=False)
    show = serializers.ChoiceField(choices=list(STOCK_FILTERS), default="all")


class StockItemSerializer(serializers.Serializer[Any]):
    """One size and colour of a design, with what is on hand."""

    variantId = serializers.UUIDField(source="id")
    productId = serializers.UUIDField(source="product_id")
    name = serializers.CharField(source="product.name")
    nameNe = serializers.CharField(source="product.name_ne")
    code = serializers.CharField(source="product.code")
    category = serializers.CharField(source="product.category.name", default="")
    size = serializers.CharField()
    colour = serializers.CharField()
    barcode = serializers.CharField()
    priceNpr = serializers.IntegerField(source="price_npr")
    onHand = serializers.IntegerField(source="on_hand")
    lowStockLevel = serializers.IntegerField(source="low_stock_level")
    costNpr = serializers.SerializerMethodField(
        help_text="Cost of one piece; null when unknown or the user may not see costs"
    )

    @extend_schema_field(serializers.IntegerField(allow_null=True))
    def get_costNpr(self, item: Any) -> int | None:
        if not self.context.get("show_cost"):
            return None
        cost: int | None = item.cost_npr
        return cost


class StockPageSerializer(serializers.Serializer[Any]):
    count = serializers.IntegerField()
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = StockItemSerializer(many=True)


class StockSummarySerializer(serializers.Serializer[Any]):
    items = serializers.IntegerField(help_text="Active sizes and colours")
    units = serializers.IntegerField(help_text="Pieces on hand")
    low = serializers.IntegerField()
    out = serializers.IntegerField()
    below = serializers.IntegerField(help_text="Sold beyond the books")
    valueNpr = serializers.IntegerField(
        source="value_npr", allow_null=True, help_text="At cost; null without cost_price.view"
    )


class AdjustmentInSerializer(serializers.Serializer[Any]):
    clientUuid = serializers.UUIDField(help_text="Made by the device; sending it again is safe")
    variantId = serializers.UUIDField()
    qtyDelta = serializers.IntegerField(
        min_value=-MAX_ADJUST_QTY, max_value=MAX_ADJUST_QTY, help_text="Positive in, negative out"
    )
    reason = serializers.ChoiceField(choices=StockAdjustment.Reason.choices)
    note = serializers.CharField(max_length=200, allow_blank=True, default="")


class CountedInSerializer(serializers.Serializer[Any]):
    variantId = serializers.UUIDField()
    countedQty = serializers.IntegerField(min_value=0, max_value=MAX_COUNTED)


class CountInSerializer(serializers.Serializer[Any]):
    clientUuid = serializers.UUIDField(help_text="Made by the device; sending it again is safe")
    note = serializers.CharField(max_length=200, allow_blank=True, default="")
    lines = serializers.ListField(
        child=CountedInSerializer(), min_length=1, max_length=MAX_COUNT_LINES
    )


class CountPreviewInSerializer(serializers.Serializer[Any]):
    variantIds = serializers.ListField(
        child=serializers.UUIDField(), min_length=1, max_length=MAX_COUNT_LINES
    )


class CountPreviewSerializer(serializers.Serializer[Any]):
    items = StockItemSerializer(many=True, help_text="What the books say now")


class CountSummarySerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    note = serializers.CharField()
    postedAt = serializers.DateTimeField(source="created_at")
    postedBy = serializers.CharField(source="created_by.full_name", default="")
    items = serializers.IntegerField(help_text="Sizes and colours counted")
    counted = serializers.IntegerField(help_text="Pieces found")
    expected = serializers.IntegerField(help_text="Pieces the books had")
    changed = serializers.IntegerField(help_text="Items whose count differed from the books")


class CountLineSerializer(serializers.Serializer[Any]):
    variantId = serializers.UUIDField(source="variant_id")
    productId = serializers.UUIDField(source="variant.product_id")
    name = serializers.CharField(source="variant.product.name")
    nameNe = serializers.CharField(source="variant.product.name_ne")
    code = serializers.CharField(source="variant.product.code")
    size = serializers.CharField(source="variant.size")
    colour = serializers.CharField(source="variant.colour")
    expectedQty = serializers.IntegerField(source="expected_qty")
    countedQty = serializers.IntegerField(source="counted_qty")


class CountDetailSerializer(CountSummarySerializer):
    lines = CountLineSerializer(many=True)


class CountPageSerializer(serializers.Serializer[Any]):
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = CountSummarySerializer(many=True)
