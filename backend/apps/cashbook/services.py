"""Cash steps sent by counter devices (1E, C2): open the day, cash in, cash out, expense.

Like bills (sales.services.push_sales), they come in the order they were taken and are answered one
by one: saved, duplicate (a retry; safe to forget) or refused with a code the device shows.
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Literal
from uuid import UUID

from django.db import IntegrityError, transaction

from apps.accounts.models import User
from apps.core.bsdate import nepal_date_of, nepal_midnight
from apps.tenancy.models import Register, Tenant

from .models import CashMovement, CashSession

Kind = Literal["OPEN", "CASH_IN", "CASH_OUT", "EXPENSE"]
CASH_STEP_KINDS: tuple[Kind, ...] = ("OPEN", "CASH_IN", "CASH_OUT", "EXPENSE")
CashRefusal = Literal["day_already_open", "day_not_found", "day_closed"]
CASH_REFUSALS: tuple[CashRefusal, ...] = ("day_already_open", "day_not_found", "day_closed")


@dataclass(frozen=True)
class CashStepIn:
    client_uuid: UUID
    kind: Kind
    day_uuid: UUID  # the day's own client_uuid; for OPEN, the same as client_uuid
    amount_npr: int  # the float, for OPEN
    note: str
    at: datetime  # the device's clock


@dataclass(frozen=True)
class CashResult:
    client_uuid: UUID
    status: Literal["saved", "duplicate", "refused"]
    code: CashRefusal | None = None


class _Refused(Exception):
    def __init__(self, code: CashRefusal) -> None:
        super().__init__(code)
        self.code = code


def push_cash(
    *, tenant: Tenant, user: User, register: Register, steps: list[CashStepIn]
) -> list[CashResult]:
    """Each step in its own savepoint: one refused step does not block the others."""
    return [_push_one(tenant=tenant, user=user, register=register, step=step) for step in steps]


def _exists(tenant: Tenant, step: CashStepIn) -> bool:
    model = CashSession if step.kind == "OPEN" else CashMovement
    return bool(model.objects.for_tenant(tenant).filter(client_uuid=step.client_uuid).exists())


def _push_one(*, tenant: Tenant, user: User, register: Register, step: CashStepIn) -> CashResult:
    if _exists(tenant, step):
        return CashResult(step.client_uuid, "duplicate")
    try:
        with transaction.atomic():
            if step.kind == "OPEN":
                _open(tenant=tenant, user=user, register=register, step=step)
            else:
                _move(tenant=tenant, user=user, step=step)
    except _Refused as refused:
        return CashResult(step.client_uuid, "refused", refused.code)
    except IntegrityError:
        # A retry racing the first send saved it a moment ago, or another device opened the day.
        if _exists(tenant, step):
            return CashResult(step.client_uuid, "duplicate")
        return CashResult(step.client_uuid, "refused", "day_already_open")
    return CashResult(step.client_uuid, "saved")


def _open(*, tenant: Tenant, user: User, register: Register, step: CashStepIn) -> None:
    sessions = CashSession.objects.for_tenant(tenant).filter(register=register)
    if sessions.filter(status=CashSession.Status.OPEN).exists():
        raise _Refused("day_already_open")
    previous: CashSession | None = sessions.order_by("-closed_at").first()
    # The first day ever starts at midnight, not at the shop's first bill years ago.
    counts_from = (
        previous.closed_at
        if previous is not None and previous.closed_at is not None
        else nepal_midnight(nepal_date_of(step.at))
    )
    CashSession.objects.create(
        tenant=tenant,
        created_by=user,
        register=register,
        client_uuid=step.client_uuid,
        opened_at=step.at,
        opening_float_npr=step.amount_npr,
        counts_from=counts_from,
    )


def _move(*, tenant: Tenant, user: User, step: CashStepIn) -> None:
    session: CashSession | None = (
        CashSession.objects.for_tenant(tenant).filter(client_uuid=step.day_uuid).first()
    )
    if session is None:
        raise _Refused("day_not_found")
    if session.status != CashSession.Status.OPEN:
        raise _Refused("day_closed")
    CashMovement.objects.create(
        tenant=tenant,
        created_by=user,
        session=session,
        client_uuid=step.client_uuid,
        kind=step.kind,
        amount_npr=step.amount_npr,
        note=step.note,
        occurred_at=step.at,
    )
