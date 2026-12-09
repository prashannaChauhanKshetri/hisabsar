"""Bills (plan §7.2 sales and payments, §8.1, §8.2).

A bill is made on the counter device, often offline, and reaches the server later through
`POST /sync/push`. The device's `client_uuid` makes that idempotent. Bills, their lines and their
payments are append-only (plan §7.1): a mistake is fixed by cancelling or returning, never by
editing. Every line keeps a copy of what was sold (name, size, colour, price, cost), so later
catalog changes never alter an old bill, and profit reports use the cost at the time of sale.
"""

from typing import ClassVar

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.catalog.models import Variant
from apps.tenancy.models import Outlet, Register, TenantModel


class BillSequence(TenantModel):
    """The highest bill number the server has seen per register and fiscal year (plan §8.2).

    The device numbers its own bills; this lets a device that lost its storage carry on after the
    last number instead of reusing one. Numbers restart each fiscal year (Shrawan 1).
    """

    register = models.ForeignKey(Register, on_delete=models.PROTECT, related_name="+")
    fiscal_year_bs = models.CharField(max_length=4)  # "8384" for 2083/84
    last_seq = models.PositiveIntegerField(default=0)
    last_return_seq = models.PositiveIntegerField(default=0, db_default=0)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["register", "fiscal_year_bs"], name="one_sequence_per_register_year"
            )
        ]

    def __str__(self) -> str:
        return f"{self.register_id} {self.fiscal_year_bs}: {self.last_seq}"


class Sale(TenantModel):
    class Kind(models.TextChoices):
        SALE = "SALE"  # returns are SaleReturn (ADR 0014)

    class Status(models.TextChoices):
        COMPLETED = "COMPLETED"
        CANCELLED = "CANCELLED"

    class VatMode(models.TextChoices):
        NONE = "none"
        INCLUDED = "included"
        ADDED = "added"

    class DiscountType(models.TextChoices):
        NPR = "npr"
        PERCENT = "percent"

    outlet = models.ForeignKey(Outlet, on_delete=models.PROTECT, related_name="+")
    register = models.ForeignKey(Register, on_delete=models.PROTECT, related_name="+")
    client_uuid = models.UUIDField(help_text="Made by the device; the idempotency key")
    bill_no = models.CharField(max_length=40)
    printed_bill_no = models.CharField(
        max_length=40,
        blank=True,
        db_default="",
        help_text="The number first printed, when another bill already had it",
    )
    fiscal_year_bs = models.CharField(max_length=4)
    seq = models.PositiveIntegerField()
    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.SALE)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.COMPLETED)
    # The VAT setting the bill was made with: the device may have been offline when it changed.
    vat_mode = models.CharField(max_length=10, choices=VatMode.choices)
    vat_rate_bp = models.PositiveIntegerField()
    bill_discount_type = models.CharField(max_length=10, choices=DiscountType.choices, blank=True)
    bill_discount_value = models.BigIntegerField(default=0)
    subtotal_npr = models.BigIntegerField()
    discount_npr = models.BigIntegerField()
    vat_npr = models.BigIntegerField()
    total_npr = models.BigIntegerField()
    billed_at = models.DateTimeField(help_text="Device time, as printed on the bill")
    customer = models.ForeignKey(
        "parties.Customer",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="bills",
        help_text="Required when part of the bill is on credit",
    )
    # Cancelling changes only these and `status`: the number and every amount stay.
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancelled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    cancel_reason = models.CharField(max_length=200, blank=True, db_default="")

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["tenant", "client_uuid"], name="sale_client_uuid"),
            models.UniqueConstraint(fields=["tenant", "bill_no"], name="sale_bill_no"),
            models.UniqueConstraint(
                fields=["register", "fiscal_year_bs", "seq"], name="sale_seq_per_register_year"
            ),
            models.CheckConstraint(
                condition=Q(subtotal_npr__gte=0, discount_npr__gte=0, vat_npr__gte=0)
                & Q(total_npr__gte=0),
                name="sale_amounts_not_negative",
            ),
            models.CheckConstraint(
                condition=Q(status="COMPLETED", cancelled_at=None)
                | (Q(status="CANCELLED", cancelled_at__isnull=False) & ~Q(cancel_reason="")),
                name="sale_cancelled_with_reason",
            ),
        ]
        indexes: ClassVar = [models.Index(fields=["tenant", "billed_at"])]

    def __str__(self) -> str:
        return self.bill_no


class SaleLine(TenantModel):
    sale = models.ForeignKey(Sale, on_delete=models.PROTECT, related_name="lines")
    variant = models.ForeignKey(Variant, on_delete=models.PROTECT, related_name="+")
    position = models.PositiveSmallIntegerField(help_text="Order on the bill, from 0")
    # What was sold, as it was then.
    product_name = models.CharField(max_length=120)
    product_name_ne = models.CharField(max_length=120, blank=True, db_default="")
    product_code = models.CharField(max_length=40)
    size = models.CharField(max_length=40, blank=True)
    colour = models.CharField(max_length=40, blank=True)
    qty = models.PositiveIntegerField()
    unit_price_npr = models.BigIntegerField(help_text="The shop's price at the counter (S1)")
    unit_cost_npr = models.BigIntegerField(null=True, help_text="Cost when sold, for profit")
    discount_type = models.CharField(max_length=10, choices=Sale.DiscountType.choices, blank=True)
    discount_value = models.BigIntegerField(default=0)
    line_discount_npr = models.BigIntegerField()
    bill_discount_npr = models.BigIntegerField(help_text="This line's share of the bill discount")
    vat_npr = models.BigIntegerField()
    total_npr = models.BigIntegerField()

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["sale", "position"], name="sale_line_position"),
            models.CheckConstraint(
                condition=Q(qty__gte=1, unit_price_npr__gte=0, total_npr__gte=0)
                & Q(line_discount_npr__gte=0, bill_discount_npr__gte=0, vat_npr__gte=0)
                & Q(
                    line_discount_npr__lte=F("unit_price_npr") * F("qty"),
                ),
                name="sale_line_amounts_valid",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.product_name} x{self.qty}"


class Payment(TenantModel):
    class Method(models.TextChoices):
        CASH = "CASH"
        QR_STATIC = "QR_STATIC"  # the shop's printed QR, a single tick (A12)
        EXCHANGE = "EXCHANGE"  # paid with items brought back from another bill (1D.4)
        CREDIT = "CREDIT"  # owed by the bill's customer (2D); as a refund: taken off what they owe

    sale = models.ForeignKey(Sale, on_delete=models.PROTECT, related_name="payments")
    method = models.CharField(max_length=12, choices=Method.choices)
    amount_npr = models.BigIntegerField()
    tendered_npr = models.BigIntegerField(help_text="Cash handed over; equals amount for QR")
    change_npr = models.BigIntegerField()

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["sale", "method"], name="one_payment_per_method"),
            models.CheckConstraint(
                condition=Q(amount_npr__gt=0, change_npr__gte=0)
                & Q(tendered_npr=F("amount_npr") + F("change_npr")),
                name="payment_amounts_valid",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.method} {self.amount_npr}"


class SaleReturn(TenantModel):
    """Items a customer brought back from one bill (plan §8.3, ADR 0014). Append-only.

    Amounts are positive: what was given back. `created_at` is when it happened.
    """

    sale = models.ForeignKey(Sale, on_delete=models.PROTECT, related_name="returns")
    client_uuid = models.UUIDField(help_text="Made by the device; the idempotency key")
    return_no = models.CharField(max_length=40)
    vat_npr = models.BigIntegerField(help_text="VAT that was in, or on top of, these items")
    total_npr = models.BigIntegerField(help_text="What the customer had paid for these items")

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["tenant", "client_uuid"], name="return_client_uuid"),
            models.UniqueConstraint(fields=["tenant", "return_no"], name="return_no"),
            models.CheckConstraint(
                condition=Q(total_npr__gte=0, vat_npr__gte=0), name="return_amounts_not_negative"
            ),
        ]

    def __str__(self) -> str:
        return self.return_no


class SaleReturnLine(TenantModel):
    sale_return = models.ForeignKey(SaleReturn, on_delete=models.PROTECT, related_name="lines")
    sale_line = models.ForeignKey(SaleLine, on_delete=models.PROTECT, related_name="returned")
    qty = models.PositiveIntegerField()
    damaged = models.BooleanField(help_text="True: it did not go back into stock (R4)")
    vat_npr = models.BigIntegerField()
    total_npr = models.BigIntegerField()

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["sale_return", "sale_line"], name="return_line_once_per_return"
            ),
            models.CheckConstraint(
                condition=Q(qty__gte=1, total_npr__gte=0, vat_npr__gte=0),
                name="return_line_amounts_valid",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.sale_line_id} x{self.qty}"


class Refund(TenantModel):
    """Money given back to a customer, on the day it was given (`created_at`). Append-only."""

    sale = models.ForeignKey(Sale, on_delete=models.PROTECT, related_name="refunds")
    sale_return = models.ForeignKey(
        SaleReturn,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="refunds",
        help_text="Empty: the whole bill was cancelled",
    )
    method = models.CharField(max_length=12, choices=Payment.Method.choices)
    amount_npr = models.BigIntegerField()

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["sale", "method"],
                condition=Q(sale_return=None),
                name="one_refund_per_method",
            ),
            models.UniqueConstraint(
                fields=["sale_return", "method"], name="one_refund_per_return_method"
            ),
            models.CheckConstraint(condition=Q(amount_npr__gt=0), name="refund_amount_positive"),
        ]

    def __str__(self) -> str:
        return f"{self.method} -{self.amount_npr}"
