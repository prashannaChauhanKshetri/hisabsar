"""Changing stock: the only way rows get into the stock ledger (plan §8.5)."""

from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID

from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.catalog.models import Variant
from apps.core.problems import ProblemError
from apps.tenancy.models import Outlet, Tenant

from .models import StockAdjustment, StockCount, StockCountLine, StockLevel, StockMovement

NEEDS_REASON = {StockMovement.Kind.ADJUSTMENT}


def default_outlet(tenant: Tenant) -> Outlet:
    outlet: Outlet | None = Outlet.objects.for_tenant(tenant).filter(is_default=True).first()
    if outlet is None:
        raise ProblemError(status_code=409, code="no_outlet", title="The shop has no outlet yet")
    return outlet


@transaction.atomic
def record_movement(
    *,
    tenant: Tenant,
    user: User | None,
    outlet: Outlet,
    variant: Variant,
    qty_delta: int,
    kind: str,
    source: Any = None,
    unit_cost_npr: int | None = None,
    reason: str = "",
    occurred_at: datetime | None = None,
) -> StockMovement:
    """Add one ledger entry and update the running total in the same transaction."""
    if qty_delta == 0:
        raise ProblemError(status_code=400, code="validation_error", title="Quantity cannot be 0")
    if kind in NEEDS_REASON and not reason.strip():
        raise ProblemError(status_code=400, code="validation_error", title="A reason is required")

    # Make sure the total row exists (ignore if another transaction just made it), then lock it:
    # two sales of the same item at the same moment must both count.
    StockLevel.objects.bulk_create(
        [StockLevel(tenant=tenant, outlet=outlet, variant=variant, on_hand=0)],
        ignore_conflicts=True,
    )
    level: StockLevel = (
        StockLevel.objects.for_tenant(tenant)
        .select_for_update()
        .get(outlet=outlet, variant=variant)
    )
    movement: StockMovement = StockMovement.objects.create(
        tenant=tenant,
        created_by=user,
        outlet=outlet,
        variant=variant,
        qty_delta=qty_delta,
        kind=kind,
        source_type=type(source).__name__ if source is not None else "",
        source_id=str(getattr(source, "pk", "")) if source is not None else "",
        unit_cost_npr=unit_cost_npr,
        reason=reason.strip(),
        **({"occurred_at": occurred_at} if occurred_at else {}),
    )
    level.on_hand += qty_delta
    level.save(update_fields=["on_hand", "updated_at"])
    return movement


@dataclass(frozen=True)
class MovementLine:
    variant: Variant
    qty_delta: int
    unit_cost_npr: int | None = None


@transaction.atomic
def record_movements(
    *,
    tenant: Tenant,
    user: User | None,
    outlet: Outlet,
    lines: list[MovementLine],
    kind: str,
    source: Any,
    occurred_at: datetime,
) -> None:
    """Many ledger entries from one document (a bill), in a fixed number of queries.

    Same rules as record_movement. Totals are locked in variant order, so two bills with the same
    items in a different order cannot deadlock each other.
    """
    if any(line.qty_delta == 0 for line in lines):
        raise ProblemError(status_code=400, code="validation_error", title="Quantity cannot be 0")
    if kind in NEEDS_REASON:
        raise ProblemError(status_code=400, code="validation_error", title="A reason is required")
    variant_ids = sorted({line.variant.pk for line in lines})
    StockLevel.objects.bulk_create(
        [StockLevel(tenant=tenant, outlet=outlet, variant_id=pk, on_hand=0) for pk in variant_ids],
        ignore_conflicts=True,
    )
    levels = {
        level.variant_id: level
        for level in StockLevel.objects.for_tenant(tenant)
        .select_for_update()
        .filter(outlet=outlet, variant_id__in=variant_ids)
        .order_by("variant_id")
    }
    StockMovement.objects.bulk_create(
        StockMovement(
            tenant=tenant,
            created_by=user,
            outlet=outlet,
            variant=line.variant,
            qty_delta=line.qty_delta,
            kind=kind,
            source_type=type(source).__name__,
            source_id=str(source.pk),
            unit_cost_npr=line.unit_cost_npr,
            occurred_at=occurred_at,
        )
        for line in lines
    )
    now = timezone.now()  # bulk_update skips auto_now, and the sync cursor needs updated_at
    for line in lines:
        levels[line.variant.pk].on_hand += line.qty_delta
    for level in levels.values():
        level.updated_at = now
    StockLevel.objects.bulk_update(levels.values(), ["on_hand", "updated_at"])


# --- Corrections by hand and stock counts (2B) ---

MAX_ADJUST_QTY = 10_000


@dataclass(frozen=True)
class AdjustmentIn:
    client_uuid: UUID
    variant: Variant
    qty_delta: int  # positive in, negative out
    reason: str  # StockAdjustment.Reason
    note: str


@transaction.atomic
def adjust_stock(*, tenant: Tenant, user: User, data: AdjustmentIn) -> StockAdjustment:
    """Correct one item's stock with a reason. Damaged and lost take stock out, found puts it back;
    another reason goes either way and needs a note. Sending the same `client_uuid` again changes
    nothing (a retry after a lost answer)."""
    found: StockAdjustment | None = (
        StockAdjustment.objects.for_tenant(tenant).filter(client_uuid=data.client_uuid).first()
    )
    if found is not None:
        return found
    reasons = StockAdjustment.Reason
    wrong_way = (data.reason in (reasons.DAMAGED, reasons.LOST) and data.qty_delta > 0) or (
        data.reason == reasons.FOUND and data.qty_delta < 0
    )
    if data.qty_delta == 0 or abs(data.qty_delta) > MAX_ADJUST_QTY or wrong_way:
        raise ProblemError(
            status_code=400, code="validation_error", title="This change does not fit the reason"
        )
    if data.reason == reasons.OTHER and not data.note.strip():
        raise ProblemError(status_code=400, code="validation_error", title="Say what happened")
    adjustment: StockAdjustment = StockAdjustment.objects.create(
        tenant=tenant,
        created_by=user,
        client_uuid=data.client_uuid,
        variant=data.variant,
        qty_delta=data.qty_delta,
        reason=data.reason,
        note=data.note.strip(),
    )
    label = reasons(data.reason).label
    record_movement(
        tenant=tenant,
        user=user,
        outlet=default_outlet(tenant),
        variant=data.variant,
        qty_delta=data.qty_delta,
        kind=StockMovement.Kind.ADJUSTMENT,
        source=adjustment,
        unit_cost_npr=data.variant.cost_npr,
        reason=f"{label}: {adjustment.note}" if adjustment.note else label,
    )
    return adjustment


@dataclass(frozen=True)
class CountedIn:
    variant: Variant
    counted_qty: int


@transaction.atomic
def post_count(
    *, tenant: Tenant, user: User, client_uuid: UUID, note: str, lines: list[CountedIn]
) -> StockCount:
    """Compare what was counted with the books and post the differences (COUNT_CORRECTION).

    Only the items counted change. The books are read with their totals locked, so a bill saved
    at the same moment is either counted before (and the difference allows for it) or after.
    Sending the same `client_uuid` again changes nothing.
    """
    found: StockCount | None = (
        StockCount.objects.for_tenant(tenant).filter(client_uuid=client_uuid).first()
    )
    if found is not None:
        return found
    if not lines or len({line.variant.pk for line in lines}) != len(lines):
        raise ProblemError(
            status_code=400, code="validation_error", title="Each item is counted once"
        )
    outlet = default_outlet(tenant)
    variant_ids = sorted(line.variant.pk for line in lines)
    StockLevel.objects.bulk_create(
        [StockLevel(tenant=tenant, outlet=outlet, variant_id=pk, on_hand=0) for pk in variant_ids],
        ignore_conflicts=True,
    )
    books = dict(
        StockLevel.objects.for_tenant(tenant)
        .select_for_update()
        .filter(outlet=outlet, variant_id__in=variant_ids)
        .order_by("variant_id")
        .values_list("variant_id", "on_hand")
    )
    count: StockCount = StockCount.objects.create(
        tenant=tenant, created_by=user, client_uuid=client_uuid, note=note.strip()
    )
    StockCountLine.objects.bulk_create(
        StockCountLine(
            tenant=tenant,
            created_by=user,
            count=count,
            variant=line.variant,
            expected_qty=books[line.variant.pk],
            counted_qty=line.counted_qty,
        )
        for line in lines
    )
    corrections = [
        MovementLine(line.variant, line.counted_qty - books[line.variant.pk], line.variant.cost_npr)
        for line in lines
        if line.counted_qty != books[line.variant.pk]
    ]
    if corrections:
        record_movements(
            tenant=tenant,
            user=user,
            outlet=outlet,
            lines=corrections,
            kind=StockMovement.Kind.COUNT_CORRECTION,
            source=count,
            occurred_at=timezone.now(),
        )
    return count
