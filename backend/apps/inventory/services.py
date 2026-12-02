"""Changing stock: the only way rows get into the stock ledger (plan §8.5)."""

from datetime import datetime
from typing import Any

from django.db import transaction

from apps.accounts.models import User
from apps.catalog.models import Variant
from apps.core.problems import ProblemError
from apps.tenancy.models import Outlet, Tenant

from .models import StockLevel, StockMovement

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
