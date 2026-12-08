"""Stock (plan §7.2 inventory, §8.5): an append-only ledger of movements, and the running total.

Stock is never "set": every change is a movement with a kind and a reason, and corrections are new
movements. StockLevel is the running total, updated in the same transaction as each movement.
"""

from typing import ClassVar

from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.catalog.models import Variant
from apps.tenancy.models import Outlet, TenantModel


class StockMovement(TenantModel):
    class Kind(models.TextChoices):
        OPENING = "OPENING"
        PURCHASE = "PURCHASE"
        SALE = "SALE"
        RETURN = "RETURN"
        ADJUSTMENT = "ADJUSTMENT"
        COUNT_CORRECTION = "COUNT_CORRECTION"
        CANCEL_REVERSAL = "CANCEL_REVERSAL"

    outlet = models.ForeignKey(Outlet, on_delete=models.PROTECT, related_name="+")
    variant = models.ForeignKey(Variant, on_delete=models.PROTECT, related_name="movements")
    qty_delta = models.IntegerField(help_text="Positive in, negative out")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    # What caused it (a sale, a purchase…), as a loose reference so any document type can be linked.
    source_type = models.CharField(max_length=40, blank=True)
    source_id = models.CharField(max_length=64, blank=True)
    unit_cost_npr = models.BigIntegerField(null=True, blank=True)
    reason = models.CharField(max_length=200, blank=True)
    occurred_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints: ClassVar = [
            models.CheckConstraint(condition=~Q(qty_delta=0), name="movement_not_zero"),
        ]
        indexes: ClassVar = [models.Index(fields=["tenant", "variant", "occurred_at"])]

    def __str__(self) -> str:
        return f"{self.kind} {self.qty_delta:+d}"


class StockLevel(TenantModel):
    """On hand per outlet and variant. A cache of the ledger's sum (a nightly job will re-check it,
    plan §8.5). May go negative: selling beyond recorded stock is allowed, with a warning (P8)."""

    outlet = models.ForeignKey(Outlet, on_delete=models.PROTECT, related_name="+")
    variant = models.ForeignKey(Variant, on_delete=models.PROTECT, related_name="stock_levels")
    on_hand = models.IntegerField(default=0)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["outlet", "variant"], name="one_level_per_outlet_variant"
            )
        ]
        indexes: ClassVar = [models.Index(fields=["tenant", "updated_at", "id"])]  # sync cursor

    def __str__(self) -> str:
        return str(self.on_hand)


class StockAdjustment(TenantModel):
    """Stock corrected by hand for one item (2B): damaged, lost, found or another reason.

    Its stock movement (ADJUSTMENT) points here. Made once per `client_uuid`, so a retry after a
    lost answer changes nothing. Append-only, like the movements.
    """

    class Reason(models.TextChoices):
        DAMAGED = "DAMAGED"
        LOST = "LOST"
        FOUND = "FOUND"
        OTHER = "OTHER"

    client_uuid = models.UUIDField(help_text="Made by the device; the idempotency key")
    variant = models.ForeignKey(Variant, on_delete=models.PROTECT, related_name="+")
    qty_delta = models.IntegerField(help_text="Positive in, negative out")
    reason = models.CharField(max_length=10, choices=Reason.choices)
    note = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["tenant", "client_uuid"], name="adjustment_client_uuid"
            ),
            models.CheckConstraint(condition=~Q(qty_delta=0), name="adjustment_not_zero"),
        ]


class StockCount(TenantModel):
    """A stock count (2B): items counted on the shelf, compared with the books, and the
    differences posted as COUNT_CORRECTION movements. Only the items counted are corrected: a count
    of one shelf leaves the rest alone. Append-only."""

    client_uuid = models.UUIDField(help_text="Made by the device; the idempotency key")
    note = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["tenant", "client_uuid"], name="count_client_uuid"),
        ]


class StockCountLine(TenantModel):
    count = models.ForeignKey(StockCount, on_delete=models.PROTECT, related_name="lines")
    variant = models.ForeignKey(Variant, on_delete=models.PROTECT, related_name="+")
    expected_qty = models.IntegerField(help_text="In the books when the count was posted")
    counted_qty = models.PositiveIntegerField()

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["count", "variant"], name="count_line_unique"),
        ]

    @property
    def difference(self) -> int:
        return self.counted_qty - self.expected_qty
