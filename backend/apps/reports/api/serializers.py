from typing import Any

from rest_framework import serializers

from apps.sales.models import Payment, Sale

MAX_DAYS = 366


class DashboardQuerySerializer(serializers.Serializer[Any]):
    firstDay = serializers.DateField(help_text="Nepal day (AD), included")
    lastDay = serializers.DateField(help_text="Nepal day (AD), included")

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        days = (attrs["lastDay"] - attrs["firstDay"]).days + 1
        if days < 1:
            raise serializers.ValidationError("The first day comes before the last day")
        if days > MAX_DAYS:
            raise serializers.ValidationError(f"At most {MAX_DAYS} days at a time")
        return attrs


class TotalsSerializer(serializers.Serializer[Any]):
    salesNpr = serializers.IntegerField(
        source="sales_npr", help_text="Bills made in the period, less money given back in it"
    )
    bills = serializers.IntegerField(help_text="Bills made in the period and not cancelled")
    averageBillNpr = serializers.IntegerField(source="average_bill_npr")
    cashNpr = serializers.IntegerField(source="cash_npr")
    qrNpr = serializers.IntegerField(source="qr_npr")
    givenBackNpr = serializers.IntegerField(
        source="given_back_npr", help_text="Given back in cash or by QR in the period"
    )


class DayPointSerializer(serializers.Serializer[Any]):
    day = serializers.DateField()
    salesNpr = serializers.IntegerField(source="sales_npr")
    bills = serializers.IntegerField()


class ItemSerializer(serializers.Serializer[Any]):
    variantId = serializers.UUIDField(source="variant_id")
    productId = serializers.UUIDField(source="product_id")
    name = serializers.CharField()
    nameNe = serializers.CharField(source="name_ne")
    code = serializers.CharField()
    size = serializers.CharField()
    colour = serializers.CharField()


class BestSellerSerializer(ItemSerializer):
    qty = serializers.IntegerField(help_text="Sold, less brought back")
    salesNpr = serializers.IntegerField(source="sales_npr")


class LowStockSerializer(ItemSerializer):
    onHand = serializers.IntegerField(source="on_hand")
    lowStockLevel = serializers.IntegerField(source="low_stock_level")


class RecentBillSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    billNo = serializers.CharField(source="bill_no")
    billedAt = serializers.DateTimeField(source="billed_at")
    totalNpr = serializers.IntegerField(source="total_npr")
    status = serializers.ChoiceField(choices=Sale.Status.choices)
    methods = serializers.SerializerMethodField()

    def get_methods(self, sale: Sale) -> list[str]:
        return [p.method for p in sale.payments.all() if p.method != Payment.Method.EXCHANGE]


class GroupSerializer(serializers.Serializer[Any]):
    name = serializers.CharField(help_text="Empty for items with no category")
    nameNe = serializers.CharField(source="name_ne")
    qty = serializers.IntegerField(help_text="Sold, less brought back")
    salesNpr = serializers.IntegerField(source="sales_npr")


class HourPointSerializer(serializers.Serializer[Any]):
    hour = serializers.IntegerField(min_value=0, max_value=23, help_text="Nepal time")
    bills = serializers.IntegerField()
    salesNpr = serializers.IntegerField(source="sales_npr")


class SlowMoverSerializer(serializers.Serializer[Any]):
    productId = serializers.UUIDField(source="product_id")
    name = serializers.CharField()
    nameNe = serializers.CharField(source="name_ne")
    code = serializers.CharField()
    onHand = serializers.IntegerField(source="on_hand")


class StockFiguresSerializer(serializers.Serializer[Any]):
    units = serializers.IntegerField(help_text="Pieces in stock")
    valueNpr = serializers.IntegerField(
        source="value_npr", allow_null=True, help_text="At cost; null without cost_price.view"
    )


class ProfitSerializer(serializers.Serializer[Any]):
    profitNpr = serializers.IntegerField(
        source="profit_npr", help_text="Sales without VAT, less cost"
    )
    marginPercent = serializers.IntegerField(source="margin_percent")
    unknownCostItems = serializers.IntegerField(
        source="unknown_cost_items", help_text="Sold items with no cost recorded: left out"
    )


class CreditSerializer(serializers.Serializer[Any]):
    owedNpr = serializers.IntegerField(
        source="owed_npr", help_text="What customers owe now; those paid ahead left out"
    )
    overdueNpr = serializers.IntegerField(source="overdue_npr")
    customersOwing = serializers.IntegerField(source="customers_owing")
    receivedNpr = serializers.IntegerField(
        source="received_npr", help_text="Paid back in the period; reversed payments left out"
    )


class DashboardSerializer(serializers.Serializer[Any]):
    firstDay = serializers.DateField(source="first_day")
    lastDay = serializers.DateField(source="last_day")
    totals = TotalsSerializer()
    previous = TotalsSerializer(help_text="The same number of days just before, to compare")
    trend = DayPointSerializer(
        many=True,
        help_text="Every day of the period (at least the 7 ending on its last day), oldest first",
    )
    bestSellers = BestSellerSerializer(source="best_sellers", many=True)
    lowStock = LowStockSerializer(source="low_stock", many=True, help_text="The lowest first")
    lowStockCount = serializers.IntegerField(source="low_stock_count")
    recentBills = RecentBillSerializer(source="recent_bills", many=True, help_text="Any day")
    categories = GroupSerializer(many=True, help_text="Most items first")
    sizes = GroupSerializer(many=True, help_text="The 6 that sold most")
    colours = GroupSerializer(many=True, help_text="The 6 that sold most")
    hours = HourPointSerializer(many=True, help_text="Hours that had bills, in order")
    slowMovers = SlowMoverSerializer(
        source="slow_movers", many=True, help_text="In stock, no sale in 30 days; most stock first"
    )
    slowMoverCount = serializers.IntegerField(source="slow_mover_count")
    stock = StockFiguresSerializer()
    profit = ProfitSerializer(allow_null=True, help_text="Null without cost_price.view")
    credit = CreditSerializer(allow_null=True, help_text="Null without ledgers.view")


# Reports (2E) -----------------------------------------------------------------------------------


class PeriodQuerySerializer(DashboardQuerySerializer):
    by = serializers.ChoiceField(
        choices=["day", "month"], default="day", help_text="One row per day or per month"
    )
    calendar = serializers.ChoiceField(
        choices=["bs", "ad"], default="bs", help_text="Whose months the rows follow"
    )


class ExportQuerySerializer(PeriodQuerySerializer):
    language = serializers.ChoiceField(
        choices=["en", "ne"], default="en", help_text="Headings and names of months"
    )


class SpanSerializer(serializers.Serializer[Any]):
    firstDay = serializers.DateField(source="first_day")
    lastDay = serializers.DateField(source="last_day", help_text="Same as firstDay for a day")


class SalesRowSerializer(SpanSerializer):
    bills = serializers.IntegerField(help_text="Made and not cancelled")
    salesNpr = serializers.IntegerField(
        source="sales_npr", help_text="Bills made, cancelled later or not"
    )
    discountNpr = serializers.IntegerField(source="discount_npr")
    givenBackNpr = serializers.IntegerField(
        source="given_back_npr", help_text="Returns, cancels and exchanges in the period"
    )
    netSalesNpr = serializers.IntegerField(
        source="net_sales_npr", help_text="Sales less given back: Home's sales"
    )
    vatNpr = serializers.IntegerField(source="vat_npr", help_text="VAT in the net sales")
    averageBillNpr = serializers.IntegerField(source="average_bill_npr")


class SalesSummarySerializer(serializers.Serializer[Any]):
    rows = SalesRowSerializer(many=True, help_text="Oldest first")
    total = SalesRowSerializer(help_text="The whole period")


class PaymentMethodsRowSerializer(SpanSerializer):
    cashNpr = serializers.IntegerField(source="cash_npr", help_text="Paid in cash on bills")
    qrNpr = serializers.IntegerField(source="qr_npr")
    creditNpr = serializers.IntegerField(
        source="credit_npr", help_text="Left on credit, less credit taken off by returns, cancels"
    )
    givenBackCashNpr = serializers.IntegerField(source="given_back_cash_npr")
    givenBackQrNpr = serializers.IntegerField(source="given_back_qr_npr")
    receivedCashNpr = serializers.IntegerField(
        source="received_cash_npr", help_text="Credit paid back; reversed payments left out"
    )
    receivedQrNpr = serializers.IntegerField(source="received_qr_npr")
    receivedBankNpr = serializers.IntegerField(source="received_bank_npr")
    moneyInNpr = serializers.IntegerField(
        source="money_in_npr", help_text="Cash and QR from bills, less given back, plus received"
    )


class PaymentMethodsSerializer(serializers.Serializer[Any]):
    rows = PaymentMethodsRowSerializer(many=True, help_text="Oldest first")
    total = PaymentMethodsRowSerializer(help_text="The whole period")


class ItemsQuerySerializer(DashboardQuerySerializer):
    group = serializers.ChoiceField(
        choices=["product", "size", "colour", "category"],
        default="product",
        help_text="One row per design, size, colour or category",
    )


class ItemsExportQuerySerializer(ItemsQuerySerializer):
    calendar = serializers.ChoiceField(choices=["bs", "ad"], default="bs")
    language = serializers.ChoiceField(choices=["en", "ne"], default="en")


class ItemPartSerializer(serializers.Serializer[Any]):
    size = serializers.CharField()
    colour = serializers.CharField()
    qty = serializers.IntegerField(help_text="Sold, less brought back")
    salesNpr = serializers.IntegerField(source="sales_npr")


class ItemsRowSerializer(serializers.Serializer[Any]):
    key = serializers.CharField(help_text="Design id, size, colour or category; empty for none")
    name = serializers.CharField()
    nameNe = serializers.CharField(source="name_ne")
    code = serializers.CharField(help_text="A design's code; empty for other groups")
    category = serializers.CharField(help_text="A design's category")
    soldQty = serializers.IntegerField(source="sold_qty", help_text="On bills made in the period")
    backQty = serializers.IntegerField(
        source="back_qty", help_text="Returned or on bills cancelled in the period"
    )
    qty = serializers.IntegerField(help_text="Sold less back")
    salesNpr = serializers.IntegerField(source="sales_npr", help_text="Sold less back, with VAT")
    sharePercent = serializers.IntegerField(
        source="share_percent", help_text="Of the period's net sales"
    )
    profitNpr = serializers.IntegerField(
        source="profit_npr", allow_null=True, help_text="Null without cost_price.view"
    )
    noCostQty = serializers.IntegerField(
        source="no_cost_qty", help_text="Pieces with no cost recorded: left out of the profit"
    )
    parts = ItemPartSerializer(many=True, help_text="A design's sizes and colours")


class ItemsSerializer(serializers.Serializer[Any]):
    rows = ItemsRowSerializer(many=True, help_text="Most sales first")
    total = ItemsRowSerializer(help_text="The whole period")


class FileQuerySerializer(serializers.Serializer[Any]):
    calendar = serializers.ChoiceField(choices=["bs", "ad"], default="bs")
    language = serializers.ChoiceField(choices=["en", "ne"], default="en")


class SlowMoversQuerySerializer(serializers.Serializer[Any]):
    days = serializers.ChoiceField(
        choices=[30, 60, 90], default=30, help_text="Nothing sold for at least this many days"
    )


class SlowMoversExportQuerySerializer(SlowMoversQuerySerializer, FileQuerySerializer):
    pass


class StockValueQuerySerializer(serializers.Serializer[Any]):
    group = serializers.ChoiceField(
        choices=["product", "size", "colour", "category"],
        default="product",
        help_text="One row per design, size, colour or category",
    )


class StockValueExportQuerySerializer(StockValueQuerySerializer, FileQuerySerializer):
    pass


class StockPartSerializer(serializers.Serializer[Any]):
    size = serializers.CharField()
    colour = serializers.CharField()
    onHand = serializers.IntegerField(source="on_hand")


class SlowRowSerializer(serializers.Serializer[Any]):
    key = serializers.CharField(help_text="The design's id; empty for the total")
    name = serializers.CharField()
    nameNe = serializers.CharField(source="name_ne")
    code = serializers.CharField()
    category = serializers.CharField()
    categoryNe = serializers.CharField(source="category_ne")
    onHand = serializers.IntegerField(source="on_hand", help_text="Pieces in stock now")
    lastSold = serializers.DateField(
        source="last_sold", allow_null=True, help_text="Nepal day of the last bill; null if never"
    )
    added = serializers.DateField(allow_null=True, help_text="Nepal day the design was added")
    days = serializers.IntegerField(help_text="Since it last sold, or since added if never sold")
    valueNpr = serializers.IntegerField(
        source="value_npr", allow_null=True, help_text="At cost; null without cost_price.view"
    )
    noCostQty = serializers.IntegerField(
        source="no_cost_qty", help_text="Pieces with no cost recorded: left out of the value"
    )
    parts = StockPartSerializer(many=True, help_text="Sizes and colours, most pieces first")


class SlowMoversSerializer(serializers.Serializer[Any]):
    days = serializers.IntegerField()
    rows = SlowRowSerializer(many=True, help_text="The longest unsold first")
    total = SlowRowSerializer()


class StockRowSerializer(serializers.Serializer[Any]):
    key = serializers.CharField(help_text="Design id, size, colour or category; empty for none")
    name = serializers.CharField()
    nameNe = serializers.CharField(source="name_ne")
    code = serializers.CharField(help_text="A design's code; empty for other groups")
    category = serializers.CharField(help_text="A design's category")
    onHand = serializers.IntegerField(source="on_hand", help_text="Pieces in stock now")
    costNpr = serializers.IntegerField(
        source="cost_npr", help_text="Value at cost, of the pieces whose cost is known"
    )
    priceNpr = serializers.IntegerField(source="price_npr", help_text="Value at selling price")
    sharePercent = serializers.IntegerField(
        source="share_percent", help_text="Of the stock's value at cost"
    )
    noCostQty = serializers.IntegerField(
        source="no_cost_qty", help_text="Pieces with no cost recorded: left out of the cost"
    )
    parts = StockPartSerializer(many=True, help_text="A design's sizes and colours")


class StockValueSerializer(serializers.Serializer[Any]):
    rows = StockRowSerializer(many=True, help_text="Most value at cost first")
    total = StockRowSerializer()


class PurchasesExportQuerySerializer(DashboardQuerySerializer, FileQuerySerializer):
    pass


class PurchasesRowSerializer(serializers.Serializer[Any]):
    key = serializers.CharField(help_text="The supplier's id; empty for the total")
    name = serializers.CharField()
    purchases = serializers.IntegerField(
        help_text="Supplier bills dated in the period, not cancelled"
    )
    pieces = serializers.IntegerField()
    subtotalNpr = serializers.IntegerField(source="subtotal_npr", help_text="Before VAT")
    vatNpr = serializers.IntegerField(source="vat_npr")
    totalNpr = serializers.IntegerField(source="total_npr")
    paidNpr = serializers.IntegerField(
        source="paid_npr", help_text="Paid in the period, not reversed"
    )
    owedNpr = serializers.IntegerField(
        source="owed_npr", help_text="Owed now; below 0 when the supplier owes the shop"
    )


class PurchasesSerializer(serializers.Serializer[Any]):
    rows = PurchasesRowSerializer(many=True, help_text="Most bought first")
    total = PurchasesRowSerializer()
