"""Customers and their credit (2D, plan §7.2 parties).

A bill paid partly or wholly on credit adds to what the customer owes; a return from it or its
cancel takes off (Q12), and so does every payment received. Each change is a line of an append-only
ledger (`CustomerLedgerEntry`), and `Customer.balance_npr` is the ledger's sum, kept in step in the
same transaction, as for suppliers (2C).
"""

from typing import ClassVar

from django.conf import settings
from django.db import models
from django.db.models import Q

from apps.tenancy.models import Register, TenantModel


class Customer(TenantModel):
    """Found at the counter by name or phone. The counter may make one while offline: it then
    chooses the id, so the bill that names the customer can be sent before the answer comes."""

    name = models.CharField(max_length=120)
    phone = models.CharField(max_length=15, help_text="Digits only; unique in the shop")
    address = models.CharField(max_length=250, blank=True)
    note = models.CharField(max_length=250, blank=True)
    is_active = models.BooleanField(default=True)
    balance_npr = models.BigIntegerField(
        default=0, help_text="What the customer owes; below 0 when they have paid ahead"
    )

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["tenant", "phone"], name="customer_phone_unique"),
        ]
        indexes: ClassVar = [models.Index(fields=["tenant", "updated_at", "id"])]

    def __str__(self) -> str:
        return self.name


class CustomerAlias(TenantModel):
    """Two counters added the same phone number while offline: the second customer becomes another
    name for the first, so the bills that named it still find the right person."""

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="+")


class PaymentMethod(models.TextChoices):
    CASH = "CASH"
    QR = "QR"
    BANK = "BANK"


class CustomerPayment(TenantModel):
    """Money a customer paid back. Cash goes into the drawer of the counter it was received at
    (Q8) and counts in that counter's day; QR counts in that day's QR check; bank in neither. A
    wrong payment is reversed, never deleted."""

    client_uuid = models.UUIDField(help_text="Made by the device; the idempotency key")
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="payments")
    amount_npr = models.BigIntegerField()
    method = models.CharField(max_length=6, choices=PaymentMethod.choices)
    register = models.ForeignKey(
        Register,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="+",
        help_text="The counter it was received at; required for cash",
    )
    received_at = models.DateTimeField(help_text="On the device's clock")
    note = models.CharField(max_length=200, blank=True)
    reversed_at = models.DateTimeField(null=True, blank=True)
    reversed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    reverse_reason = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["tenant", "client_uuid"], name="customer_payment_client_uuid"
            ),
            models.CheckConstraint(condition=Q(amount_npr__gt=0), name="customer_payment_positive"),
            models.CheckConstraint(
                condition=~Q(method="CASH") | Q(register__isnull=False),
                name="customer_cash_has_counter",
            ),
        ]
        indexes: ClassVar = [models.Index(fields=["tenant", "register", "created_at"])]


class CustomerLedgerEntry(TenantModel):
    """One line of a customer's statement. Positive: they owe more; negative: less."""

    class Kind(models.TextChoices):
        CREDIT = "CREDIT"  # a bill's credit part
        RETURN = "RETURN"  # items back from a credit bill (Q12)
        BILL_CANCELLED = "BILL_CANCELLED"
        PAYMENT = "PAYMENT"
        PAYMENT_REVERSED = "PAYMENT_REVERSED"

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="ledger")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    amount_npr = models.BigIntegerField()
    balance_after_npr = models.BigIntegerField()
    sale = models.ForeignKey(
        "sales.Sale", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    sale_return = models.ForeignKey(
        "sales.SaleReturn", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    payment = models.ForeignKey(
        CustomerPayment, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )

    class Meta:
        constraints: ClassVar = [
            models.CheckConstraint(condition=~Q(amount_npr=0), name="customer_ledger_not_zero"),
        ]
        indexes: ClassVar = [
            models.Index(fields=["tenant", "customer", "id"]),
            models.Index(fields=["tenant", "customer", "kind", "created_at"]),
        ]
