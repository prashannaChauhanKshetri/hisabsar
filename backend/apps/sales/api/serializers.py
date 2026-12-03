"""Bills on the wire. camelCase names, whole-rupee amounts (`…Npr`, ADR 0009)."""

from typing import Any

from rest_framework import serializers

from ..models import Payment, Sale
from ..pricing import MAX_VAT_RATE_BP
from ..services import REFUSAL_CODES

MAX_SALES_PER_PUSH = 50
MAX_LINES_PER_SALE = 200
MAX_QTY = 999


class DiscountSerializer(serializers.Serializer[Any]):
    type = serializers.ChoiceField(choices=Sale.DiscountType.choices)
    value = serializers.IntegerField(min_value=0, help_text="Rupees, or a whole percent 0-100")


class SaleLineInSerializer(serializers.Serializer[Any]):
    variantId = serializers.UUIDField()
    qty = serializers.IntegerField(min_value=1, max_value=MAX_QTY)
    unitPriceNpr = serializers.IntegerField(min_value=0)
    discount = DiscountSerializer(allow_null=True, required=False, default=None)


class PaymentInSerializer(serializers.Serializer[Any]):
    method = serializers.ChoiceField(choices=Payment.Method.choices)
    amountNpr = serializers.IntegerField(min_value=1)
    tenderedNpr = serializers.IntegerField(
        min_value=0, allow_null=True, required=False, default=None, help_text="Cash handed over"
    )


class TotalsSerializer(serializers.Serializer[Any]):
    subtotalNpr = serializers.IntegerField(min_value=0)
    discountNpr = serializers.IntegerField(min_value=0)
    vatNpr = serializers.IntegerField(min_value=0)
    totalNpr = serializers.IntegerField(min_value=0)


class SaleInSerializer(serializers.Serializer[Any]):
    clientUuid = serializers.UUIDField(help_text="Made by the device; sending it again is safe")
    billNo = serializers.CharField(max_length=40)
    seq = serializers.IntegerField(min_value=1, max_value=999_999)
    billedAt = serializers.DateTimeField()
    vatMode = serializers.ChoiceField(choices=Sale.VatMode.choices)
    vatRateBp = serializers.IntegerField(min_value=0, max_value=MAX_VAT_RATE_BP)
    billDiscount = DiscountSerializer(allow_null=True, required=False, default=None)
    lines = serializers.ListField(
        child=SaleLineInSerializer(), min_length=1, max_length=MAX_LINES_PER_SALE
    )
    payments = serializers.ListField(
        child=PaymentInSerializer(), max_length=len(Payment.Method.choices)
    )
    totals = TotalsSerializer()


class SyncPushSerializer(serializers.Serializer[Any]):
    registerId = serializers.UUIDField()
    sales = serializers.ListField(
        child=SaleInSerializer(), min_length=1, max_length=MAX_SALES_PER_PUSH
    )


class PushResultSerializer(serializers.Serializer[Any]):
    clientUuid = serializers.UUIDField(source="client_uuid")
    status = serializers.ChoiceField(choices=["saved", "duplicate", "refused"])
    saleId = serializers.UUIDField(source="sale.id", allow_null=True, default=None)
    billNo = serializers.CharField(source="sale.bill_no", allow_null=True, default=None)
    code = serializers.ChoiceField(
        choices=REFUSAL_CODES, allow_null=True, help_text="Why a bill was refused"
    )


class SyncPushResponseSerializer(serializers.Serializer[Any]):
    results = PushResultSerializer(many=True)
