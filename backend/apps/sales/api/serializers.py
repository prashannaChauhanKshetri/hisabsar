"""Bills on the wire. camelCase names, whole-rupee amounts (`…Npr`, ADR 0009)."""

from typing import Any

from django.core.files.storage import default_storage
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.catalog.models import OptionValue
from apps.parties.services import CUSTOMER_REFUSALS

from ..models import Payment, Sale, SaleLine
from ..pricing import MAX_VAT_RATE_BP
from ..services import PUSH_STATUSES, REFUSAL_CODES
from ..shop_settings import BILL_FOOTER_MAX, BILL_PREFIX, MAX_OVERDUE_DAYS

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


# Money is given back in cash or by QR (R2).
REFUND_METHODS = [(Payment.Method.CASH, "Cash"), (Payment.Method.QR_STATIC, "QR")]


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


class ReturnLineInSerializer(serializers.Serializer[Any]):
    saleLineId = serializers.UUIDField()
    qty = serializers.IntegerField(min_value=1, max_value=MAX_QTY)
    damaged = serializers.BooleanField(help_text="True: it does not go back into stock")


class ExchangeInSerializer(serializers.Serializer[Any]):
    saleId = serializers.UUIDField(help_text="The bill the items came from")
    lines = serializers.ListField(
        child=ReturnLineInSerializer(), min_length=1, max_length=MAX_LINES_PER_SALE
    )
    refundMethod = serializers.ChoiceField(
        choices=REFUND_METHODS, help_text="For the difference, when the new items cost less"
    )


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
    exchange = ExchangeInSerializer(
        required=False,
        default=None,
        allow_null=True,
        help_text="Set when items brought back from another bill pay for this one",
    )
    customerId = serializers.UUIDField(
        required=False,
        allow_null=True,
        default=None,
        help_text="The bill's customer; required for a CREDIT payment",
    )


class CustomerPushInSerializer(serializers.Serializer[Any]):
    """A customer added at the counter, perhaps offline: the counter chose the id."""

    id = serializers.UUIDField()
    name = serializers.CharField(max_length=120)
    phone = serializers.CharField(max_length=20)
    address = serializers.CharField(max_length=250, allow_blank=True, default="")
    note = serializers.CharField(max_length=250, allow_blank=True, default="")


class SyncPushSerializer(serializers.Serializer[Any]):
    registerId = serializers.UUIDField()
    customers = serializers.ListField(
        child=CustomerPushInSerializer(),
        max_length=MAX_SALES_PER_PUSH,
        default=list,
        help_text="Saved before the bills, so a bill can name a customer made with it",
    )
    sales = serializers.ListField(child=SaleInSerializer(), max_length=MAX_SALES_PER_PUSH)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if not attrs["customers"] and not attrs["sales"]:
            raise serializers.ValidationError("Nothing to send")
        return attrs


class PushResultSerializer(serializers.Serializer[Any]):
    clientUuid = serializers.UUIDField(source="client_uuid")
    status = serializers.ChoiceField(choices=list(PUSH_STATUSES))
    saleId = serializers.UUIDField(source="sale.id", allow_null=True, default=None)
    billNo = serializers.CharField(source="sale.bill_no", allow_null=True, default=None)
    code = serializers.ChoiceField(
        choices=REFUSAL_CODES, allow_null=True, help_text="Why a bill was refused"
    )


class CustomerPushResultSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField(help_text="As the counter sent it")
    status = serializers.ChoiceField(choices=list(PUSH_STATUSES))
    customerId = serializers.UUIDField(
        source="customer.id",
        allow_null=True,
        default=None,
        help_text="Who it is now: another customer when the phone was already known",
    )
    balanceNpr = serializers.IntegerField(
        source="customer.balance_npr", allow_null=True, default=None
    )
    code = serializers.ChoiceField(
        choices=CUSTOMER_REFUSALS, allow_null=True, help_text="Why a customer was refused"
    )


class SyncPushResponseSerializer(serializers.Serializer[Any]):
    customers = CustomerPushResultSerializer(many=True)
    results = PushResultSerializer(many=True)


# --- Bills already made ---


class SalesQuerySerializer(serializers.Serializer[Any]):
    search = serializers.CharField(required=False, help_text="Part of a bill number")
    firstDay = serializers.DateField(required=False, help_text="Nepal day (AD), included")
    lastDay = serializers.DateField(required=False, help_text="Nepal day (AD), included")
    method = serializers.ChoiceField(
        choices=Payment.Method.choices, required=False, help_text="Paid with this, fully or partly"
    )
    status = serializers.ChoiceField(choices=Sale.Status.choices, required=False)


class SalePaymentSerializer(serializers.Serializer[Any]):
    method = serializers.ChoiceField(choices=Payment.Method.choices)
    amountNpr = serializers.IntegerField(source="amount_npr")
    tenderedNpr = serializers.IntegerField(source="tendered_npr", help_text="Cash handed over")
    changeNpr = serializers.IntegerField(source="change_npr")


class RefundSerializer(serializers.Serializer[Any]):
    method = serializers.ChoiceField(choices=Payment.Method.choices)
    amountNpr = serializers.IntegerField(source="amount_npr")


class SaleCancelSerializer(serializers.Serializer[Any]):
    reason = serializers.CharField(max_length=200)
    refundMethod = serializers.ChoiceField(
        choices=REFUND_METHODS,
        allow_null=True,
        required=False,
        default=None,
        help_text="How the money is given back; null = the way it was paid",
    )


class SaleReturnCreateSerializer(serializers.Serializer[Any]):
    clientUuid = serializers.UUIDField(help_text="Made by the device; sending it again is safe")
    lines = serializers.ListField(
        child=ReturnLineInSerializer(), min_length=1, max_length=MAX_LINES_PER_SALE
    )
    refundMethod = serializers.ChoiceField(choices=REFUND_METHODS)


class SaleReturnLineSerializer(serializers.Serializer[Any]):
    saleLineId = serializers.UUIDField(source="sale_line_id")
    qty = serializers.IntegerField()
    damaged = serializers.BooleanField()


class SaleReturnSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    returnNo = serializers.CharField(source="return_no")
    returnedAt = serializers.DateTimeField(source="created_at")
    takenBy = serializers.CharField(source="created_by.full_name", default="")
    vatNpr = serializers.IntegerField(source="vat_npr")
    totalNpr = serializers.IntegerField(source="total_npr")
    lines = SaleReturnLineSerializer(many=True)
    refunds = RefundSerializer(many=True)


class SaleSummarySerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    status = serializers.ChoiceField(choices=Sale.Status.choices)
    billNo = serializers.CharField(source="bill_no")
    printedBillNo = serializers.CharField(
        source="printed_bill_no",
        help_text="The number on the customer's paper, if the bill got another one later",
    )
    billedAt = serializers.DateTimeField(source="billed_at")
    itemCount = serializers.IntegerField(source="item_count")
    totalNpr = serializers.IntegerField(source="total_npr")
    payments = SalePaymentSerializer(many=True)
    soldBy = serializers.CharField(source="created_by.full_name", default="")
    customerId = serializers.UUIDField(source="customer_id", allow_null=True)
    customerName = serializers.CharField(source="customer.name", default="")
    returnedNpr = serializers.SerializerMethodField(help_text="Given back for returned items")

    def get_returnedNpr(self, sale: Sale) -> int:  # camelCase is the wire name
        return sum(r.total_npr for r in sale.returns.all())


class SalePageSerializer(serializers.Serializer[Any]):
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = SaleSummarySerializer(many=True)


class SaleLineSerializer(serializers.Serializer[Any]):
    """As it was sold. No cost price: a bill never shows it."""

    id = serializers.UUIDField()
    productName = serializers.CharField(source="product_name")
    productNameNe = serializers.CharField(source="product_name_ne")
    productCode = serializers.CharField(source="product_code")
    size = serializers.CharField()
    colour = serializers.CharField()
    qty = serializers.IntegerField()
    unitPriceNpr = serializers.IntegerField(source="unit_price_npr")
    lineDiscountNpr = serializers.IntegerField(source="line_discount_npr")
    totalNpr = serializers.IntegerField(
        source="total_npr", help_text="What the customer paid for this line"
    )
    returnedQty = serializers.SerializerMethodField()

    def get_returnedQty(self, line: SaleLine) -> int:  # camelCase is the wire name
        return sum(r.qty for r in line.returned.all())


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
    purchaseVatInCost = serializers.BooleanField(
        source="purchase_vat_in_cost", help_text="Supplier VAT is counted in cost prices"
    )
    creditOverdueDays = serializers.IntegerField(
        source="credit_overdue_days", help_text="Credit older than this many days is overdue"
    )
    logoUrl = serializers.CharField(source="logo_url", allow_null=True)


class SaleDetailSerializer(SaleSummarySerializer):
    """Everything the bill shows, to read it or print it again."""

    vatMode = serializers.ChoiceField(choices=Sale.VatMode.choices, source="vat_mode")
    vatRateBp = serializers.IntegerField(source="vat_rate_bp")
    subtotalNpr = serializers.IntegerField(source="subtotal_npr")
    discountNpr = serializers.IntegerField(source="discount_npr")
    vatNpr = serializers.IntegerField(source="vat_npr")
    customerPhone = serializers.CharField(source="customer.phone", default="")
    lines = SaleLineSerializer(many=True)
    cancelledAt = serializers.DateTimeField(source="cancelled_at", allow_null=True)
    cancelledBy = serializers.CharField(source="cancelled_by.full_name", default="")
    cancelReason = serializers.CharField(source="cancel_reason")
    refunds = RefundSerializer(many=True, help_text="Given back when the bill was cancelled")
    returns = SaleReturnSerializer(many=True)
    givenBack = RefundSerializer(
        many=True,
        source="exchange_given_back",
        help_text="An exchange: the difference given back, when the returned items were worth more",
    )
    shop = serializers.SerializerMethodField(help_text="As the shop is now")

    @extend_schema_field(ShopSerializer)
    def get_shop(self, sale: Sale) -> Any:
        return ShopSerializer(self.context["shop"]).data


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
    purchaseVatInCost = serializers.BooleanField(required=False)
    creditOverdueDays = serializers.IntegerField(
        min_value=1, max_value=MAX_OVERDUE_DAYS, required=False
    )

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


# --- GET /sync/pull: what a counter device keeps for selling offline ---


class SyncCategorySerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    name = serializers.CharField()
    nameNe = serializers.CharField(source="name_ne")
    sortOrder = serializers.IntegerField(
        source="sort_order", help_text="Order of the chips on Sell"
    )


class SyncOptionSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    kind = serializers.ChoiceField(choices=OptionValue.Kind.choices)
    value = serializers.CharField()
    hex = serializers.CharField()
    sortOrder = serializers.IntegerField(source="sort_order")


class SyncProductSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    code = serializers.CharField()
    name = serializers.CharField()
    nameNe = serializers.CharField(source="name_ne")
    categoryId = serializers.UUIDField(source="category_id", allow_null=True)
    fabric = serializers.CharField()
    isActive = serializers.BooleanField(source="is_active", help_text="False: not on sale")
    thumbUrl = serializers.SerializerMethodField(help_text="Tile photo; null when there is none")

    def get_thumbUrl(self, product: Any) -> str | None:  # camelCase is the wire name
        # The whole-product photo first, else the first colour's (photos are prefetched, ordered).
        photos = list(product.photos.all())
        cover = next((p for p in photos if not p.colour), photos[0] if photos else None)
        return str(default_storage.url(cover.thumb)) if cover else None


class SyncVariantSerializer(serializers.Serializer[Any]):
    """No cost price: the device never needs it, and the server records it at the time of sale."""

    id = serializers.UUIDField()
    productId = serializers.UUIDField(source="product_id")
    size = serializers.CharField()
    colour = serializers.CharField()
    barcode = serializers.CharField()
    priceNpr = serializers.IntegerField(source="price_npr")
    lowStockLevel = serializers.IntegerField(source="low_stock_level")
    isActive = serializers.BooleanField(source="is_active")


class SyncStockSerializer(serializers.Serializer[Any]):
    variantId = serializers.UUIDField(source="variant_id")
    onHand = serializers.IntegerField(source="on_hand", help_text="May be below zero (P8)")


class SyncCustomerSerializer(serializers.Serializer[Any]):
    """For finding a customer at the counter, and what they owe as the server last knew it."""

    id = serializers.UUIDField()
    name = serializers.CharField()
    phone = serializers.CharField()
    balanceNpr = serializers.IntegerField(source="balance_npr")
    isActive = serializers.BooleanField(source="is_active", help_text="False: not offered")


class SyncBillSequenceSerializer(serializers.Serializer[Any]):
    fiscalYearBs = serializers.CharField(source="fiscal_year_bs", help_text="8384 = 2083/84")
    lastSeq = serializers.IntegerField(source="last_seq")


class SyncPullSerializer(serializers.Serializer[Any]):
    """One page of changes. Store them, then pull again with `cursor` while `hasMore` is true."""

    cursor = serializers.CharField(help_text="Send back as ?cursor= on the next pull")
    hasMore = serializers.BooleanField(source="has_more")
    shop = ShopSerializer()
    categories = SyncCategorySerializer(many=True)
    options = SyncOptionSerializer(many=True)
    products = SyncProductSerializer(many=True)
    variants = SyncVariantSerializer(many=True)
    stock = SyncStockSerializer(many=True)
    customers = SyncCustomerSerializer(many=True)
    billSequences = SyncBillSequenceSerializer(
        many=True, source="bill_sequences", help_text="This register's highest bill numbers"
    )
