"""Suppliers and purchases (2C, plan §7.2 purchasing).

A purchase copies the supplier's paper bill: it adds the pieces to stock (PURCHASE movements) and
sets each item's cost. What the shop owes each supplier is a ledger (`SupplierLedgerEntry`): every
purchase adds, every payment takes off, and mistakes are fixed by reversing entries (decisions Q2,
Q7). `Supplier.balance_npr` is the ledger's sum, kept in step in the same transaction, like stock
levels and movements.
"""

from typing import ClassVar

from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Lower

from apps.catalog.models import Variant
from apps.tenancy.models import Outlet, TenantModel


class Supplier(TenantModel):
    name = models.CharField(max_length=120)
    phone = models.CharField(max_length=20, blank=True)
    address = models.CharField(max_length=250, blank=True)
    pan_no = models.CharField(max_length=9, blank=True, help_text="Nine digits, or empty")
    is_active = models.BooleanField(default=True)
    balance_npr = models.BigIntegerField(
        default=0, help_text="What the shop owes; below 0 when the supplier owes the shop"
    )

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint("tenant", Lower("name"), name="supplier_name_unique"),
        ]

    def __str__(self) -> str:
        return self.name


class PaymentMethod(models.TextChoices):
    CASH = "CASH"
    BANK = "BANK"
    QR = "QR"


class Purchase(TenantModel):
    """One supplier bill. Never edited: a wrong one is cancelled (pieces back out, its amount off
    the balance) and entered again. Made once per `client_uuid`."""

    class Status(models.TextChoices):
        POSTED = "POSTED"
        CANCELLED = "CANCELLED"

    client_uuid = models.UUIDField(help_text="Made by the device; the idempotency key")
    outlet = models.ForeignKey(Outlet, on_delete=models.PROTECT, related_name="+")
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="purchases")
    ref_no = models.CharField(max_length=40, help_text="The supplier's bill number")
    billed_on = models.DateField(help_text="The date on the supplier's bill")
    with_vat = models.BooleanField(help_text="The supplier's bill shows VAT")
    vat_rate_bp = models.PositiveIntegerField(help_text="1300 = 13 %; 0 without VAT")
    vat_in_cost = models.BooleanField(help_text="The shop counted VAT in the cost price (Q5)")
    subtotal_npr = models.BigIntegerField(help_text="Before VAT")
    vat_npr = models.BigIntegerField()
    total_npr = models.BigIntegerField()
    paid_npr = models.BigIntegerField(help_text="Paid when it was entered")
    note = models.CharField(max_length=200, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.POSTED)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancelled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    cancel_reason = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["tenant", "client_uuid"], name="purchase_client_uuid"),
            # The same supplier bill cannot be entered twice, unless the first was cancelled.
            models.UniqueConstraint(
                "supplier",
                Lower("ref_no"),
                condition=Q(status="POSTED"),
                name="purchase_ref_unique",
            ),
            models.CheckConstraint(
                condition=Q(subtotal_npr__gte=0, vat_npr__gte=0)
                & Q(total_npr=F("subtotal_npr") + F("vat_npr")),
                name="purchase_adds_up",
            ),
            models.CheckConstraint(
                condition=Q(paid_npr__gte=0, paid_npr__lte=F("total_npr")),
                name="purchase_paid_in_range",
            ),
        ]
        indexes: ClassVar = [models.Index(fields=["tenant", "billed_on"])]

    def __str__(self) -> str:
        return self.ref_no


class PurchaseLine(TenantModel):
    purchase = models.ForeignKey(Purchase, on_delete=models.PROTECT, related_name="lines")
    variant = models.ForeignKey(Variant, on_delete=models.PROTECT, related_name="+")
    qty = models.PositiveIntegerField()
    unit_cost_npr = models.BigIntegerField(help_text="As on the supplier's bill, before VAT")
    line_total_npr = models.BigIntegerField(help_text="Pieces times unit cost, before VAT")
    vat_npr = models.BigIntegerField(help_text="Rounded half up per line")
    cost_set_npr = models.BigIntegerField(help_text="The cost it gave the item (Q3, Q5)")
    cost_before_npr = models.BigIntegerField(
        null=True, blank=True, help_text="The item's cost before, put back on cancel if unchanged"
    )

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["purchase", "variant"], name="purchase_line_unique"),
            models.CheckConstraint(
                condition=Q(qty__gt=0, unit_cost_npr__gte=0, vat_npr__gte=0, cost_set_npr__gte=0),
                name="purchase_line_amounts",
            ),
        ]


class SupplierPayment(TenantModel):
    """Money paid to a supplier. Never touches the counter's drawer (Q4, Q9). A wrong payment is
    reversed, not deleted."""

    client_uuid = models.UUIDField(help_text="Made by the device; the idempotency key")
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="payments")
    purchase = models.ForeignKey(
        Purchase,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="payments",
        help_text="Set when paid while entering that purchase",
    )
    amount_npr = models.BigIntegerField()
    method = models.CharField(max_length=6, choices=PaymentMethod.choices)
    paid_on = models.DateField()
    note = models.CharField(max_length=200, blank=True)
    reversed_at = models.DateTimeField(null=True, blank=True)
    reversed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    reverse_reason = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["tenant", "client_uuid"], name="payment_client_uuid"),
            models.CheckConstraint(condition=Q(amount_npr__gt=0), name="payment_positive"),
        ]


class SupplierLedgerEntry(TenantModel):
    """One line of a supplier's statement. Positive: the shop owes more; negative: less."""

    class Kind(models.TextChoices):
        PURCHASE = "PURCHASE"
        PAYMENT = "PAYMENT"
        PURCHASE_CANCELLED = "PURCHASE_CANCELLED"
        PAYMENT_REVERSED = "PAYMENT_REVERSED"

    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="ledger")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    amount_npr = models.BigIntegerField()
    balance_after_npr = models.BigIntegerField()
    purchase = models.ForeignKey(
        Purchase, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    payment = models.ForeignKey(
        SupplierPayment, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        constraints: ClassVar = [
            models.CheckConstraint(condition=~Q(amount_npr=0), name="ledger_not_zero"),
        ]
        indexes: ClassVar = [models.Index(fields=["tenant", "supplier", "id"])]
