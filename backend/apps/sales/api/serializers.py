"""Bills on the wire. camelCase names, whole-rupee amounts (`…Npr`, ADR 0009)."""

from typing import Any

from django.core.files.storage import default_storage
from rest_framework import serializers

from ..models import Payment, Sale
from ..pricing import MAX_VAT_RATE_BP
from ..services import REFUSAL_CODES
from ..shop_settings import BILL_FOOTER_MAX, BILL_PREFIX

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


# --- Settings → Shop ---

PAN = r"^[0-9]{9}$"  # Nepal's PAN/VAT number: nine digits


def logo_url(name: str) -> str | None:
    """Where the browser loads the logo: /media/... locally, R2 once deployed."""
    return str(default_storage.url(name)) if name else None


class ShopSerializer(serializers.Serializer[Any]):
    """What a bill shows about the shop (S5), and how bills are numbered and taxed."""

    name = serializers.CharField()
    legalName = serializers.CharField(source="legal_name")
    panVatNo = serializers.CharField(source="pan_vat_no")
    phone = serializers.CharField()
    address = serializers.CharField()
    vatMode = serializers.ChoiceField(choices=Sale.VatMode.choices, source="vat_mode")
    vatRateBp = serializers.IntegerField(source="vat_rate_bp", help_text="1300 = 13 %")
    billPrefix = serializers.CharField(source="bill_prefix")
    billPrefixLocked = serializers.BooleanField(
        source="bill_prefix_locked", help_text="True once a bill exists: the prefix is fixed"
    )
    billFooter = serializers.CharField(source="bill_footer")
    logoUrl = serializers.CharField(source="logo_url", allow_null=True)


class ShopUpdateSerializer(serializers.Serializer[Any]):
    """Send only what changed. Text is trimmed; the prefix is upper-cased."""

    name = serializers.CharField(max_length=120, required=False)
    legalName = serializers.CharField(max_length=200, required=False, allow_blank=True)
    panVatNo = serializers.RegexField(PAN, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    address = serializers.CharField(max_length=250, required=False, allow_blank=True)
    vatMode = serializers.ChoiceField(choices=Sale.VatMode.choices, required=False)
    vatRateBp = serializers.IntegerField(min_value=0, max_value=MAX_VAT_RATE_BP, required=False)
    billPrefix = serializers.CharField(max_length=6, required=False)
    billFooter = serializers.CharField(max_length=BILL_FOOTER_MAX, required=False, allow_blank=True)

    def validate_billPrefix(self, value: str) -> str:  # camelCase: DRF names it after the field
        prefix = value.upper()
        if not BILL_PREFIX.match(prefix):
            raise serializers.ValidationError("2 to 6 letters or digits")
        return prefix


class ShopBrandSerializer(serializers.Serializer[Any]):
    """The little the login page may show before anyone signs in."""

    name = serializers.CharField()
    logoUrl = serializers.CharField(allow_null=True)


class LogoUploadSerializer(serializers.Serializer[Any]):
    file = serializers.FileField()


class RegisterSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    code = serializers.CharField(help_text="Printed in bill numbers, e.g. R1")
    name = serializers.CharField()
    outletName = serializers.CharField(source="outlet.name")
