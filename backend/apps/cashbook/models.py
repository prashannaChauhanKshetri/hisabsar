"""The cash drawer (plan §6 `cashbook`, 1E): a day per counter, and the cash that moves in it.

Bills and refunds are not copied here: a day's summary reads them (selectors.day_summary).
"""

from typing import ClassVar

from django.conf import settings
from django.db import models
from django.db.models import Q

from apps.tenancy.models import Register, TenantModel

# Notes counted one by one when closing (plan §12.7.9). Coins are counted as one amount.
NOTES_NPR = (1000, 500, 100, 50, 20, 10, 5)


class WhatFor(models.TextChoices):
    """What an expense was for (2F, Q18). Optional: empty is "Not grouped", like older ones."""

    RENT = "RENT"
    ELECTRICITY = "ELECTRICITY"
    STAFF = "STAFF"
    TRANSPORT = "TRANSPORT"
    TEA = "TEA", "Tea and snacks"
    SUPPLIES = "SUPPLIES", "Shop supplies"  # bags, tags, thread
    OTHER = "OTHER"


class CashSession(TenantModel):
    """One day at one counter, from opening (with the float) to closing (1E.2).

    Closing records the count and what Hisabsar expected at that moment, then the day never changes
    again (a database trigger refuses it). Its other figures are read from bills and refunds, which
    are append-only, so they stay as they were.

    `client_uuid` is made by the device that opened it, so cash steps taken offline can name their
    day before the server has seen it. The day counts what reached the server after `counts_from`
    (the end of the counter's previous day) and before it closed.
    """

    class Status(models.TextChoices):
        OPEN = "OPEN"
        CLOSED = "CLOSED"

    register = models.ForeignKey(Register, on_delete=models.PROTECT, related_name="cash_sessions")
    client_uuid = models.UUIDField(help_text="Made by the device; the idempotency key")
    status = models.CharField(max_length=6, choices=Status.choices, default=Status.OPEN)
    opened_at = models.DateTimeField(help_text="On the device's clock")
    opening_float_npr = models.BigIntegerField()
    counts_from = models.DateTimeField(help_text="Bills and refunds after this belong to the day")
    closed_at = models.DateTimeField(null=True, blank=True, help_text="On the server's clock")
    closed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    notes = models.JSONField(
        default=dict, blank=True, help_text='Notes counted: {"1000": 3, "500": 0, ...}'
    )
    coins_npr = models.BigIntegerField(null=True, blank=True)
    counted_cash_npr = models.BigIntegerField(null=True, blank=True, help_text="Notes and coins")
    expected_cash_npr = models.BigIntegerField(
        null=True, blank=True, help_text="What the drawer should have held when it was counted"
    )
    qr_npr = models.BigIntegerField(null=True, blank=True, help_text="QR in Hisabsar at closing")
    qr_merchant_npr = models.BigIntegerField(
        null=True, blank=True, help_text="Typed from the merchant app"
    )
    cash_reason = models.CharField(max_length=200, blank=True)
    qr_reason = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["tenant", "client_uuid"], name="cash_session_client_uuid"
            ),
            models.UniqueConstraint(
                fields=["register"], condition=Q(status="OPEN"), name="one_open_day_per_register"
            ),
            models.CheckConstraint(
                condition=Q(opening_float_npr__gte=0), name="float_not_negative"
            ),
            # Open: nothing of the close yet. Closed: the whole count, signed by someone.
            models.CheckConstraint(
                condition=Q(
                    status="OPEN",
                    closed_at__isnull=True,
                    closed_by__isnull=True,
                    counted_cash_npr__isnull=True,
                )
                | Q(
                    status="CLOSED",
                    closed_at__isnull=False,
                    closed_by__isnull=False,
                    coins_npr__gte=0,
                    counted_cash_npr__gte=0,
                    expected_cash_npr__isnull=False,
                    qr_npr__isnull=False,
                    qr_merchant_npr__gte=0,
                ),
                name="closed_day_is_complete",
            ),
        ]

    @property
    def note_counts(self) -> list[dict[str, int]]:
        """The notes counted at closing, largest first."""
        return [{"note_npr": v, "count": self.notes.get(str(v), 0)} for v in NOTES_NPR]

    def __str__(self) -> str:
        return f"{self.register_id} {self.opened_at:%Y-%m-%d}"


class CashMovement(TenantModel):
    """Cash put in or taken out of the drawer by hand. Append-only."""

    class Kind(models.TextChoices):
        CASH_IN = "CASH_IN"
        CASH_OUT = "CASH_OUT"
        EXPENSE = "EXPENSE"  # paid from the drawer; grouped by what_for since 2F (Q18)

    session = models.ForeignKey(CashSession, on_delete=models.PROTECT, related_name="movements")
    client_uuid = models.UUIDField(help_text="Made by the device; the idempotency key")
    kind = models.CharField(max_length=8, choices=Kind.choices)
    amount_npr = models.BigIntegerField()
    note = models.CharField(max_length=200)
    occurred_at = models.DateTimeField(help_text="On the device's clock")
    what_for = models.CharField(
        max_length=12,
        choices=WhatFor.choices,
        blank=True,
        db_default="",
        help_text="Expenses only; empty when not grouped",
    )

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["tenant", "client_uuid"], name="cash_movement_client_uuid"
            ),
            models.CheckConstraint(condition=Q(amount_npr__gt=0), name="cash_movement_positive"),
            models.CheckConstraint(
                condition=Q(kind="EXPENSE") | Q(what_for=""),
                name="cash_movement_what_for_expense",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.kind} {self.amount_npr}"


class Expense(TenantModel):
    """An expense paid outside the drawer: rent by bank, a bill paid by QR or from the owner's
    pocket (2F, Q20). It never changes Day close. One paid from the drawer is a CashMovement.

    A wrong one is reversed with a reason, never edited or deleted (Q21): it stays listed and its
    amount no longer counts.
    """

    class PaidFrom(models.TextChoices):
        BANK = "BANK"
        QR = "QR"  # the owner's wallet or the shop's QR account
        OWNER = "OWNER"  # the owner's pocket

    client_uuid = models.UUIDField(help_text="Made by the device; the idempotency key")
    spent_on = models.DateField(help_text="The Nepal day it was paid")
    amount_npr = models.BigIntegerField()
    paid_from = models.CharField(max_length=5, choices=PaidFrom.choices)
    what_for = models.CharField(max_length=12, choices=WhatFor.choices, blank=True)
    note = models.CharField(max_length=200, blank=True)
    reversed_at = models.DateTimeField(null=True, blank=True)
    reversed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    reverse_reason = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["tenant", "client_uuid"], name="expense_client_uuid"),
            models.CheckConstraint(condition=Q(amount_npr__gt=0), name="expense_positive"),
            models.CheckConstraint(
                condition=Q(reversed_at__isnull=True)
                | Q(reversed_by__isnull=False) & ~Q(reverse_reason=""),
                name="expense_reversed_with_reason",
            ),
        ]
        indexes: ClassVar = [models.Index(fields=["tenant", "spent_on"])]

    def __str__(self) -> str:
        return f"{self.paid_from} {self.amount_npr}"
