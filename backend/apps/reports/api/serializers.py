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
