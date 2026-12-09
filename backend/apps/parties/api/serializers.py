from typing import Any

from rest_framework import serializers

from apps.sales.models import Payment, Sale

from ..models import CustomerLedgerEntry, PaymentMethod
from ..selectors import CUSTOMER_FILTERS
from ..services import MAX_PAYMENT_NPR

# --- Customers ---


class CustomerQuerySerializer(serializers.Serializer[Any]):
    search = serializers.CharField(
        required=False, allow_blank=True, max_length=100, help_text="Name or phone"
    )
    show = serializers.ChoiceField(
        choices=list(CUSTOMER_FILTERS),
        default="all",
        help_text="owes: owes something; overdue: part of it is older than the shop's limit",
    )


class CustomerSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    name = serializers.CharField()
    phone = serializers.CharField(help_text="Digits only")
    address = serializers.CharField()
    note = serializers.CharField()
    isActive = serializers.BooleanField(source="is_active")
    balanceNpr = serializers.IntegerField(
        source="balance_npr", help_text="What the customer owes; below 0 when paid ahead"
    )
    overdueNpr = serializers.IntegerField(
        source="overdue_npr", help_text="The part of what they owe older than the shop's limit"
    )
    lastBillAt = serializers.DateTimeField(source="last_bill_at", allow_null=True)
    billCount = serializers.IntegerField(source="bill_count")


class CustomerPageSerializer(serializers.Serializer[Any]):
    count = serializers.IntegerField()
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = CustomerSerializer(many=True)


class CustomerInSerializer(serializers.Serializer[Any]):
    """New customer, or (PATCH) only what changed."""

    name = serializers.CharField(max_length=120)
    phone = serializers.CharField(max_length=20, help_text="7 to 10 digits; +977 is dropped")
    address = serializers.CharField(max_length=250, required=False, allow_blank=True)
    note = serializers.CharField(max_length=250, required=False, allow_blank=True)
    isActive = serializers.BooleanField(required=False, source="is_active")


class CustomerLedgerEntrySerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    kind = serializers.ChoiceField(choices=CustomerLedgerEntry.Kind.choices)
    amountNpr = serializers.IntegerField(
        source="amount_npr", help_text="Positive: owes more; negative: less"
    )
    balanceAfterNpr = serializers.IntegerField(source="balance_after_npr")
    at = serializers.DateTimeField(source="created_at")
    by = serializers.CharField(source="created_by.full_name", default="")
    saleId = serializers.UUIDField(source="sale_id", allow_null=True)
    billNo = serializers.CharField(source="sale.bill_no", default="")
    returnNo = serializers.CharField(source="sale_return.return_no", default="")
    paymentId = serializers.UUIDField(source="payment_id", allow_null=True)
    method = serializers.ChoiceField(
        choices=PaymentMethod.choices, source="payment.method", default=None, allow_null=True
    )
    note = serializers.SerializerMethodField()
    reversed = serializers.SerializerMethodField(help_text="A payment reversed later")

    def get_note(self, entry: CustomerLedgerEntry) -> str:
        if entry.kind == CustomerLedgerEntry.Kind.BILL_CANCELLED and entry.sale:
            return entry.sale.cancel_reason
        if entry.kind == CustomerLedgerEntry.Kind.PAYMENT_REVERSED and entry.payment:
            return entry.payment.reverse_reason
        return entry.payment.note if entry.payment else ""

    def get_reversed(self, entry: CustomerLedgerEntry) -> bool:
        return (
            entry.kind == CustomerLedgerEntry.Kind.PAYMENT
            and entry.payment is not None
            and entry.payment.reversed_at is not None
        )


class CustomerLedgerPageSerializer(serializers.Serializer[Any]):
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = CustomerLedgerEntrySerializer(many=True)


class CustomerBillSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    billNo = serializers.CharField(source="bill_no")
    billedAt = serializers.DateTimeField(source="billed_at")
    totalNpr = serializers.IntegerField(source="total_npr")
    creditNpr = serializers.SerializerMethodField(help_text="The part left on credit")
    pieces = serializers.IntegerField()
    status = serializers.ChoiceField(choices=Sale.Status.choices)

    def get_creditNpr(self, sale: Sale) -> int:  # camelCase: DRF names it after the field
        return sum(p.amount_npr for p in sale.payments.all() if p.method == Payment.Method.CREDIT)


class CustomerBillPageSerializer(serializers.Serializer[Any]):
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = CustomerBillSerializer(many=True)


class CustomerPaymentInSerializer(serializers.Serializer[Any]):
    clientUuid = serializers.UUIDField(help_text="Made by the device; sending it again is safe")
    amountNpr = serializers.IntegerField(min_value=1, max_value=MAX_PAYMENT_NPR)
    method = serializers.ChoiceField(choices=PaymentMethod.choices)
    registerId = serializers.UUIDField(
        required=False, allow_null=True, help_text="The counter it was received at; cash needs one"
    )
    receivedAt = serializers.DateTimeField(help_text="On the device's clock")
    note = serializers.CharField(max_length=200, allow_blank=True, default="")


class CustomerReasonInSerializer(serializers.Serializer[Any]):
    reason = serializers.CharField(max_length=200)
