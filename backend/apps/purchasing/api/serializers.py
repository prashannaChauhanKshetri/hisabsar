from typing import Any

from rest_framework import serializers

from apps.sales.api.serializers import PAN

from ..models import PaymentMethod, Purchase, SupplierLedgerEntry
from ..selectors import SUPPLIER_FILTERS
from ..services import MAX_LINES, MAX_QTY, MAX_UNIT_COST

MAX_AMOUNT = 1_000_000_000  # NPR 100 crore


# --- Suppliers ---


class SupplierQuerySerializer(serializers.Serializer[Any]):
    search = serializers.CharField(required=False, allow_blank=True, max_length=100)
    show = serializers.ChoiceField(
        choices=list(SUPPLIER_FILTERS), default="active", help_text="owed: a balance either way"
    )


class SupplierSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    name = serializers.CharField()
    phone = serializers.CharField()
    address = serializers.CharField()
    panNo = serializers.CharField(source="pan_no")
    isActive = serializers.BooleanField(source="is_active")
    balanceNpr = serializers.IntegerField(
        source="balance_npr", help_text="What the shop owes; below 0 when the supplier owes"
    )
    lastPurchaseOn = serializers.DateField(source="last_purchase_on", allow_null=True)
    purchaseCount = serializers.IntegerField(source="purchase_count")


class SupplierPageSerializer(serializers.Serializer[Any]):
    count = serializers.IntegerField()
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = SupplierSerializer(many=True)


class SupplierInSerializer(serializers.Serializer[Any]):
    """New supplier, or (PATCH) only what changed."""

    name = serializers.CharField(max_length=120)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    address = serializers.CharField(max_length=250, required=False, allow_blank=True)
    panNo = serializers.RegexField(PAN, required=False, allow_blank=True, source="pan_no")
    isActive = serializers.BooleanField(required=False, source="is_active")


class LedgerEntrySerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    kind = serializers.ChoiceField(choices=SupplierLedgerEntry.Kind.choices)
    amountNpr = serializers.IntegerField(
        source="amount_npr", help_text="Positive: owed more; negative: less"
    )
    balanceAfterNpr = serializers.IntegerField(source="balance_after_npr")
    at = serializers.DateTimeField(source="created_at")
    by = serializers.CharField(source="created_by.full_name", default="")
    purchaseId = serializers.UUIDField(source="purchase_id", allow_null=True)
    refNo = serializers.CharField(source="purchase.ref_no", default="")
    billedOn = serializers.DateField(source="purchase.billed_on", default=None)
    paymentId = serializers.UUIDField(source="payment_id", allow_null=True)
    method = serializers.ChoiceField(
        choices=PaymentMethod.choices, source="payment.method", default=None, allow_null=True
    )
    paidOn = serializers.DateField(source="payment.paid_on", default=None)
    note = serializers.SerializerMethodField()
    reversed = serializers.SerializerMethodField(help_text="A payment reversed later")

    def get_note(self, entry: SupplierLedgerEntry) -> str:
        if entry.kind == SupplierLedgerEntry.Kind.PURCHASE_CANCELLED and entry.purchase:
            return entry.purchase.cancel_reason
        if entry.kind == SupplierLedgerEntry.Kind.PAYMENT_REVERSED and entry.payment:
            return entry.payment.reverse_reason
        return entry.payment.note if entry.payment else ""

    def get_reversed(self, entry: SupplierLedgerEntry) -> bool:
        return (
            entry.kind == SupplierLedgerEntry.Kind.PAYMENT
            and entry.payment is not None
            and entry.payment.reversed_at is not None
        )


class LedgerPageSerializer(serializers.Serializer[Any]):
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = LedgerEntrySerializer(many=True)


class SupplierPaymentInSerializer(serializers.Serializer[Any]):
    clientUuid = serializers.UUIDField(help_text="Made by the device; sending it again is safe")
    amountNpr = serializers.IntegerField(min_value=1, max_value=MAX_AMOUNT)
    method = serializers.ChoiceField(choices=PaymentMethod.choices)
    paidOn = serializers.DateField(help_text="Nepal day (AD)")
    note = serializers.CharField(max_length=200, allow_blank=True, default="")


class ReasonInSerializer(serializers.Serializer[Any]):
    reason = serializers.CharField(max_length=200)


# --- Purchases ---


class PurchaseQuerySerializer(serializers.Serializer[Any]):
    supplierId = serializers.UUIDField(required=False)
    search = serializers.CharField(
        required=False, allow_blank=True, max_length=100, help_text="Bill number or supplier"
    )
    firstDay = serializers.DateField(required=False, help_text="Nepal day (AD), included")
    lastDay = serializers.DateField(required=False, help_text="Nepal day (AD), included")


class PurchaseSummarySerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    supplierId = serializers.UUIDField(source="supplier_id")
    supplierName = serializers.CharField(source="supplier.name")
    refNo = serializers.CharField(source="ref_no")
    billedOn = serializers.DateField(source="billed_on")
    totalNpr = serializers.IntegerField(source="total_npr")
    paidNpr = serializers.IntegerField(source="paid_npr", help_text="Paid when it was entered")
    items = serializers.IntegerField(help_text="Sizes and colours")
    pieces = serializers.IntegerField()
    status = serializers.ChoiceField(choices=Purchase.Status.choices)
    enteredAt = serializers.DateTimeField(source="created_at")
    enteredBy = serializers.CharField(source="created_by.full_name", default="")


class PurchasePageSerializer(serializers.Serializer[Any]):
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = PurchaseSummarySerializer(many=True)


class PurchaseLineSerializer(serializers.Serializer[Any]):
    variantId = serializers.UUIDField(source="variant_id")
    productId = serializers.UUIDField(source="variant.product_id")
    name = serializers.CharField(source="variant.product.name")
    nameNe = serializers.CharField(source="variant.product.name_ne")
    code = serializers.CharField(source="variant.product.code")
    size = serializers.CharField(source="variant.size")
    colour = serializers.CharField(source="variant.colour")
    barcode = serializers.CharField(source="variant.barcode")
    priceNpr = serializers.IntegerField(source="variant.price_npr", help_text="Selling price now")
    qty = serializers.IntegerField()
    unitCostNpr = serializers.IntegerField(source="unit_cost_npr", help_text="Before VAT")
    lineTotalNpr = serializers.IntegerField(source="line_total_npr")
    vatNpr = serializers.IntegerField(source="vat_npr")
    costSetNpr = serializers.IntegerField(source="cost_set_npr", help_text="The item's new cost")


class PurchasePaymentSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    amountNpr = serializers.IntegerField(source="amount_npr")
    method = serializers.ChoiceField(choices=PaymentMethod.choices)
    paidOn = serializers.DateField(source="paid_on")
    reversedAt = serializers.DateTimeField(source="reversed_at", allow_null=True)


class PurchaseDetailSerializer(PurchaseSummarySerializer):
    withVat = serializers.BooleanField(source="with_vat")
    vatRateBp = serializers.IntegerField(source="vat_rate_bp")
    vatInCost = serializers.BooleanField(source="vat_in_cost")
    subtotalNpr = serializers.IntegerField(source="subtotal_npr")
    vatNpr = serializers.IntegerField(source="vat_npr")
    note = serializers.CharField()
    lines = PurchaseLineSerializer(many=True)
    payments = PurchasePaymentSerializer(many=True, help_text="Paid while entering it")
    cancelledAt = serializers.DateTimeField(source="cancelled_at", allow_null=True)
    cancelledBy = serializers.CharField(source="cancelled_by.full_name", default="")
    cancelReason = serializers.CharField(source="cancel_reason")


class PurchaseLineInSerializer(serializers.Serializer[Any]):
    variantId = serializers.UUIDField()
    qty = serializers.IntegerField(min_value=1, max_value=MAX_QTY)
    unitCostNpr = serializers.IntegerField(
        min_value=0, max_value=MAX_UNIT_COST, help_text="As on the supplier's bill, before VAT"
    )


class PurchaseInSerializer(serializers.Serializer[Any]):
    clientUuid = serializers.UUIDField(help_text="Made by the device; sending it again is safe")
    supplierId = serializers.UUIDField()
    refNo = serializers.CharField(max_length=40, help_text="The supplier's bill number")
    billedOn = serializers.DateField(help_text="The date on the supplier's bill (AD)")
    withVat = serializers.BooleanField(help_text="The supplier's bill shows VAT")
    lines = serializers.ListField(
        child=PurchaseLineInSerializer(), min_length=1, max_length=MAX_LINES
    )
    paidNpr = serializers.IntegerField(min_value=0, max_value=MAX_AMOUNT)
    paidBy = serializers.ChoiceField(
        choices=PaymentMethod.choices, allow_null=True, default=None, help_text="When paidNpr > 0"
    )
    note = serializers.CharField(max_length=200, allow_blank=True, default="")
