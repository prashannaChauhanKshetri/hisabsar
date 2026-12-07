"""The cash drawer (plan §6 `cashbook`, 1E): a day per counter, and the cash that moves in it.

Bills and refunds are not copied here: a day's summary reads them (selectors.day_summary).
"""

from typing import ClassVar

from django.db import models
from django.db.models import Q

from apps.tenancy.models import Register, TenantModel


class CashSession(TenantModel):
    """One day at one counter, from opening (with the float) to closing (1E.2).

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
        ]

    def __str__(self) -> str:
        return f"{self.register_id} {self.opened_at:%Y-%m-%d}"


class CashMovement(TenantModel):
    """Cash put in or taken out of the drawer by hand. Append-only."""

    class Kind(models.TextChoices):
        CASH_IN = "CASH_IN"
        CASH_OUT = "CASH_OUT"
        EXPENSE = "EXPENSE"  # paid from the drawer; a note, no groups (C3)

    session = models.ForeignKey(CashSession, on_delete=models.PROTECT, related_name="movements")
    client_uuid = models.UUIDField(help_text="Made by the device; the idempotency key")
    kind = models.CharField(max_length=8, choices=Kind.choices)
    amount_npr = models.BigIntegerField()
    note = models.CharField(max_length=200)
    occurred_at = models.DateTimeField(help_text="On the device's clock")

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["tenant", "client_uuid"], name="cash_movement_client_uuid"
            ),
            models.CheckConstraint(condition=Q(amount_npr__gt=0), name="cash_movement_positive"),
        ]

    def __str__(self) -> str:
        return f"{self.kind} {self.amount_npr}"
