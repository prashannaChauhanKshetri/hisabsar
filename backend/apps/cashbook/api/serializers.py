from typing import Any

from rest_framework import serializers

from apps.sales.services import PUSH_STATUSES

from ..models import CashMovement, CashSession
from ..services import CASH_REFUSALS, CASH_STEP_KINDS

MAX_STEPS_PER_PUSH = 200
MAX_AMOUNT_NPR = 100_000_000


class CashStepInSerializer(serializers.Serializer[Any]):
    clientUuid = serializers.UUIDField(help_text="Made by the device; sending it again is safe")
    kind = serializers.ChoiceField(choices=list(CASH_STEP_KINDS))
    dayUuid = serializers.UUIDField(help_text="The day's clientUuid; for OPEN, its own")
    amountNpr = serializers.IntegerField(
        min_value=0, max_value=MAX_AMOUNT_NPR, help_text="The float, for OPEN"
    )
    note = serializers.CharField(max_length=200, allow_blank=True, default="")
    at = serializers.DateTimeField(help_text="When, on the device's clock")

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["kind"] == "OPEN" and attrs["dayUuid"] != attrs["clientUuid"]:
            raise serializers.ValidationError("Opening a day: dayUuid is its own clientUuid")
        if attrs["kind"] != "OPEN" and attrs["amountNpr"] == 0:
            raise serializers.ValidationError("Cash in, cash out and expenses need an amount")
        if attrs["kind"] != "OPEN" and not attrs["note"].strip():
            raise serializers.ValidationError("Cash in, cash out and expenses need a note")
        return attrs


class CashPushSerializer(serializers.Serializer[Any]):
    registerId = serializers.UUIDField()
    steps = serializers.ListField(
        child=CashStepInSerializer(), min_length=1, max_length=MAX_STEPS_PER_PUSH
    )


class CashResultSerializer(serializers.Serializer[Any]):
    clientUuid = serializers.UUIDField(source="client_uuid")
    status = serializers.ChoiceField(choices=list(PUSH_STATUSES))
    code = serializers.ChoiceField(choices=list(CASH_REFUSALS), allow_null=True)


class CashPushResponseSerializer(serializers.Serializer[Any]):
    results = CashResultSerializer(many=True)


class CashMovementSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    clientUuid = serializers.UUIDField(source="client_uuid")
    kind = serializers.ChoiceField(choices=CashMovement.Kind.choices)
    amountNpr = serializers.IntegerField(source="amount_npr")
    note = serializers.CharField()
    occurredAt = serializers.DateTimeField(source="occurred_at")
    by = serializers.CharField(source="created_by.full_name", default="")


class DaySummarySerializer(serializers.Serializer[Any]):
    floatNpr = serializers.IntegerField(source="float_npr")
    cashSalesNpr = serializers.IntegerField(source="cash_sales_npr")
    qrSalesNpr = serializers.IntegerField(source="qr_sales_npr")
    cashRefundsNpr = serializers.IntegerField(source="cash_refunds_npr")
    qrRefundsNpr = serializers.IntegerField(source="qr_refunds_npr")
    cashInNpr = serializers.IntegerField(source="cash_in_npr")
    cashOutNpr = serializers.IntegerField(source="cash_out_npr")
    expensesNpr = serializers.IntegerField(source="expenses_npr")
    expectedCashNpr = serializers.IntegerField(source="expected_cash_npr")
    qrNpr = serializers.IntegerField(source="qr_npr", help_text="QR taken less QR given back")
    bills = serializers.IntegerField()
    lateBills = serializers.IntegerField(
        source="late_bills", help_text="Made before the day began, received during it"
    )


class CashDaySerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    clientUuid = serializers.UUIDField(source="client_uuid")
    status = serializers.ChoiceField(choices=CashSession.Status.choices)
    openedAt = serializers.DateTimeField(source="opened_at")
    openedBy = serializers.CharField(source="created_by.full_name", default="")
    summary = DaySummarySerializer()
    movements = CashMovementSerializer(many=True)


class CashDayResponseSerializer(serializers.Serializer[Any]):
    day = CashDaySerializer(allow_null=True, help_text="The counter's open day; null if none")


class CashDayQuerySerializer(serializers.Serializer[Any]):
    registerId = serializers.UUIDField()
