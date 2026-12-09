from typing import Any

from rest_framework import serializers

from apps.parties.models import PaymentMethod
from apps.reports.api.serializers import DashboardQuerySerializer, FileQuerySerializer
from apps.sales.services import PUSH_STATUSES

from ..models import NOTES_NPR, CashMovement, CashSession, Expense, WhatFor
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
    whatFor = serializers.ChoiceField(
        choices=WhatFor.choices,
        allow_blank=True,
        default="",
        help_text="What an expense was for; empty when not grouped",
    )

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
    whatFor = serializers.ChoiceField(source="what_for", choices=WhatFor.choices, allow_blank=True)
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
    creditSalesNpr = serializers.IntegerField(
        source="credit_sales_npr", help_text="Left on credit (less taken off): not in the drawer"
    )
    creditReceivedCashNpr = serializers.IntegerField(
        source="credit_received_cash_npr", help_text="Credit paid back in cash: in the drawer"
    )
    creditReceivedQrNpr = serializers.IntegerField(
        source="credit_received_qr_npr", help_text="Credit paid back by QR"
    )
    expectedCashNpr = serializers.IntegerField(source="expected_cash_npr")
    qrNpr = serializers.IntegerField(
        source="qr_npr", help_text="QR taken less QR given back, with credit paid back by QR"
    )
    bills = serializers.IntegerField()
    lateBills = serializers.IntegerField(
        source="late_bills", help_text="Made before the day began, received during it"
    )


class NoteCountSerializer(serializers.Serializer[Any]):
    noteNpr = serializers.ChoiceField(source="note_npr", choices=list(NOTES_NPR))
    count = serializers.IntegerField(min_value=0, max_value=100_000)


class CashClosingSerializer(serializers.Serializer[Any]):
    """The count when the day was closed, and what Hisabsar expected at that moment."""

    closedAt = serializers.DateTimeField(source="closed_at")
    closedBy = serializers.CharField(source="closed_by.full_name", default="")
    notes = NoteCountSerializer(source="note_counts", many=True)
    coinsNpr = serializers.IntegerField(source="coins_npr")
    countedCashNpr = serializers.IntegerField(source="counted_cash_npr")
    expectedCashNpr = serializers.IntegerField(source="expected_cash_npr")
    qrNpr = serializers.IntegerField(source="qr_npr")
    qrMerchantNpr = serializers.IntegerField(source="qr_merchant_npr")
    cashReason = serializers.CharField(source="cash_reason")
    qrReason = serializers.CharField(source="qr_reason")


class CashDaySerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    clientUuid = serializers.UUIDField(source="client_uuid")
    registerCode = serializers.CharField(source="register.code")
    status = serializers.ChoiceField(choices=CashSession.Status.choices)
    openedAt = serializers.DateTimeField(source="opened_at")
    openedBy = serializers.CharField(source="created_by.full_name", default="")
    summary = DaySummarySerializer()
    movements = CashMovementSerializer(many=True)
    closing = CashClosingSerializer(allow_null=True, help_text="Null while the day is open")


class CashCloseSerializer(serializers.Serializer[Any]):
    notes = NoteCountSerializer(
        many=True, help_text="Every note, once each, even when none were counted"
    )
    coinsNpr = serializers.IntegerField(min_value=0, max_value=MAX_AMOUNT_NPR)
    qrMerchantNpr = serializers.IntegerField(
        min_value=0, max_value=MAX_AMOUNT_NPR, help_text="Typed from the merchant app"
    )
    expectedCashNpr = serializers.IntegerField(
        min_value=-MAX_AMOUNT_NPR,
        max_value=MAX_AMOUNT_NPR,
        help_text="As shown while counting; refused with day_changed if bills arrived since",
    )
    qrNpr = serializers.IntegerField(min_value=-MAX_AMOUNT_NPR, max_value=MAX_AMOUNT_NPR)
    cashReason = serializers.CharField(max_length=200, allow_blank=True, default="")
    qrReason = serializers.CharField(max_length=200, allow_blank=True, default="")

    def validate_notes(self, notes: list[dict[str, int]]) -> list[dict[str, int]]:
        values = [n["note_npr"] for n in notes]
        if sorted(values) != sorted(NOTES_NPR):
            raise serializers.ValidationError(
                "Count every note once: 1000, 500, 100, 50, 20, 10, 5"
            )
        return notes


class CashDayRowSerializer(serializers.Serializer[Any]):
    """An earlier day in the list: the figures kept when it closed."""

    id = serializers.UUIDField()
    registerCode = serializers.CharField(source="register.code")
    openedAt = serializers.DateTimeField(source="opened_at")
    closedAt = serializers.DateTimeField(source="closed_at")
    closedBy = serializers.CharField(source="closed_by.full_name", default="")
    expectedCashNpr = serializers.IntegerField(source="expected_cash_npr")
    countedCashNpr = serializers.IntegerField(source="counted_cash_npr")
    qrNpr = serializers.IntegerField(source="qr_npr")
    qrMerchantNpr = serializers.IntegerField(source="qr_merchant_npr")


class CashDayPageSerializer(serializers.Serializer[Any]):
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = CashDayRowSerializer(many=True)


class CashDaysQuerySerializer(serializers.Serializer[Any]):
    registerId = serializers.UUIDField(required=False, help_text="Only this counter's days")


class CashDayResponseSerializer(serializers.Serializer[Any]):
    day = CashDaySerializer(allow_null=True, help_text="The counter's open day; null if none")


class CashDayQuerySerializer(serializers.Serializer[Any]):
    registerId = serializers.UUIDField()


# --- The cash book and expenses (2F) ---


class BookExportQuerySerializer(DashboardQuerySerializer, FileQuerySerializer):
    pass


class BookRowSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    day = serializers.DateField(help_text="The Nepal day it opened (AD)")
    registerCode = serializers.CharField(source="register_code")
    status = serializers.ChoiceField(choices=CashSession.Status.choices)
    floatNpr = serializers.IntegerField(source="float_npr")
    cashSalesNpr = serializers.IntegerField(source="cash_sales_npr")
    cashRefundsNpr = serializers.IntegerField(source="cash_refunds_npr")
    creditReceivedCashNpr = serializers.IntegerField(source="credit_received_cash_npr")
    cashInNpr = serializers.IntegerField(source="cash_in_npr")
    cashOutNpr = serializers.IntegerField(source="cash_out_npr")
    expensesNpr = serializers.IntegerField(source="expenses_npr", help_text="From the drawer")
    expectedCashNpr = serializers.IntegerField(source="expected_cash_npr")
    countedCashNpr = serializers.IntegerField(
        source="counted_cash_npr", allow_null=True, help_text="Null while the day is open"
    )
    differenceNpr = serializers.IntegerField(
        source="difference_npr", allow_null=True, help_text="Counted less expected"
    )
    cashReason = serializers.CharField(source="cash_reason")
    leftNpr = serializers.IntegerField(
        source="left_npr",
        allow_null=True,
        help_text="Counted, less the next day's float at this counter; null until it opens",
    )
    closedBy = serializers.CharField(source="closed_by")


class BookTotalSerializer(serializers.Serializer[Any]):
    cashSalesNpr = serializers.IntegerField(source="cash_sales_npr")
    cashRefundsNpr = serializers.IntegerField(source="cash_refunds_npr")
    creditReceivedCashNpr = serializers.IntegerField(source="credit_received_cash_npr")
    cashInNpr = serializers.IntegerField(source="cash_in_npr")
    cashOutNpr = serializers.IntegerField(source="cash_out_npr")
    expensesNpr = serializers.IntegerField(source="expenses_npr")
    differenceNpr = serializers.IntegerField(source="difference_npr")
    leftNpr = serializers.IntegerField(source="left_npr")


class SupplierPaidSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    paidOn = serializers.DateField(source="paid_on")
    supplier = serializers.CharField()
    method = serializers.ChoiceField(choices=PaymentMethod.choices)
    amountNpr = serializers.IntegerField(source="amount_npr")
    note = serializers.CharField()


class CashBookSerializer(serializers.Serializer[Any]):
    rows = BookRowSerializer(many=True, help_text="Oldest first; an open day last")
    total = BookTotalSerializer()
    supplierPayments = SupplierPaidSerializer(
        source="supplier_payments", many=True, help_text="Never from the drawer (Q4, Q9)"
    )
    supplierPaymentsNpr = serializers.IntegerField(source="supplier_payments_npr")


STEP_KINDS = ["OPEN", "SALE", "REFUND", "CREDIT_RECEIVED", "CASH_IN", "CASH_OUT", "EXPENSE"]


class StepSerializer(serializers.Serializer[Any]):
    at = serializers.DateTimeField(help_text="When it happened, on the device's clock")
    kind = serializers.ChoiceField(choices=STEP_KINDS)
    detail = serializers.CharField(help_text="The bill's number, the customer, or the note")
    whatFor = serializers.ChoiceField(source="what_for", choices=WhatFor.choices, allow_blank=True)
    amountNpr = serializers.IntegerField(source="amount_npr", help_text="Negative when out")
    runningNpr = serializers.IntegerField(
        source="running_npr", help_text="What the drawer should hold after it"
    )


class BookDaySerializer(serializers.Serializer[Any]):
    row = BookRowSerializer()
    steps = StepSerializer(many=True)


EXPENSE_PAID_FROM = ["DRAWER", *Expense.PaidFrom.values]


class ExpenseRowSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    day = serializers.DateField()
    paidFrom = serializers.ChoiceField(source="paid_from", choices=EXPENSE_PAID_FROM)
    whatFor = serializers.ChoiceField(source="what_for", choices=WhatFor.choices, allow_blank=True)
    amountNpr = serializers.IntegerField(source="amount_npr")
    note = serializers.CharField()
    registerCode = serializers.CharField(source="register_code", help_text="From a drawer only")
    by = serializers.CharField()
    reversedAt = serializers.DateTimeField(source="reversed_at", allow_null=True)
    reversedBy = serializers.CharField(source="reversed_by")
    reverseReason = serializers.CharField(source="reverse_reason")


class WhatForTotalSerializer(serializers.Serializer[Any]):
    whatFor = serializers.ChoiceField(source="what_for", choices=WhatFor.choices, allow_blank=True)
    amountNpr = serializers.IntegerField(source="amount_npr")


class ExpensesSerializer(serializers.Serializer[Any]):
    rows = ExpenseRowSerializer(many=True, help_text="Newest first; reversed ones too")
    totalNpr = serializers.IntegerField(source="total_npr", help_text="Not reversed")
    drawerNpr = serializers.IntegerField(source="drawer_npr")
    outsideNpr = serializers.IntegerField(source="outside_npr")
    byWhatFor = WhatForTotalSerializer(source="by_what_for", many=True, help_text="Largest first")


class ExpenseInSerializer(serializers.Serializer[Any]):
    clientUuid = serializers.UUIDField(help_text="Made by the device; sending it again is safe")
    spentOn = serializers.DateField(help_text="The Nepal day it was paid (AD)")
    amountNpr = serializers.IntegerField(min_value=1, max_value=MAX_AMOUNT_NPR)
    paidFrom = serializers.ChoiceField(choices=Expense.PaidFrom.choices)
    whatFor = serializers.ChoiceField(choices=WhatFor.choices, allow_blank=True, default="")
    note = serializers.CharField(max_length=200, allow_blank=True, default="")


class ExpenseReverseSerializer(serializers.Serializer[Any]):
    reason = serializers.CharField(max_length=200)
