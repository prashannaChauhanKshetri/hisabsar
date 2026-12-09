"""Cash at the counter (1E).

Cash steps sent by counter devices (C2): open the day, cash in, cash out, expense. Like bills
(sales.services.push_sales), they come in the order they were taken and are answered one by one:
saved, duplicate (a retry; safe to forget) or refused with a code the device shows.

Closing the day (1E.2) needs the internet: the server counts every bill and refund (C2).
"""

from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal
from uuid import UUID

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.audit.services import record as audit
from apps.core.bsdate import nepal_date_of, nepal_midnight
from apps.core.locks import hold_drawer
from apps.core.problems import ProblemError
from apps.tenancy.models import Register, Tenant

from .models import NOTES_NPR, CashMovement, CashSession, Expense
from .selectors import day_summary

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
    what_for: str = ""  # WhatFor, for an expense (Q18); empty: not grouped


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
    # Locked: if the day is being closed, wait for it, then see that it is closed.
    session: CashSession | None = (
        CashSession.objects.for_tenant(tenant)
        .select_for_update()
        .filter(client_uuid=step.day_uuid)
        .first()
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
        what_for=step.what_for if step.kind == "EXPENSE" else "",
    )


@dataclass(frozen=True)
class CloseIn:
    notes: dict[int, int]  # how many of each note in NOTES_NPR
    coins_npr: int
    qr_merchant_npr: int
    # What the owner saw while counting. If bills arrived since, the owner must look again.
    expected_cash_npr: int
    qr_npr: int
    cash_reason: str  # required when the count differs (C4)
    qr_reason: str

    @property
    def counted_cash_npr(self) -> int:
        return sum(value * count for value, count in self.notes.items()) + self.coins_npr


@transaction.atomic
def close_day(*, tenant: Tenant, user: User, day_id: UUID, close: CloseIn) -> CashSession | None:
    """Count the drawer and close the day. None when the day is not in this shop.

    Closing a closed day again (a retry after a lost answer) changes nothing: the day is its own
    idempotency key.
    """
    session: CashSession | None = (
        CashSession.objects.for_tenant(tenant).select_for_update().filter(pk=day_id).first()
    )
    if session is None or session.status == CashSession.Status.CLOSED:
        return session
    # No bill, cancel or return of this counter is half-saved now, and none starts until we end.
    hold_drawer(session.register_id, alone=True)
    summary = day_summary(tenant, session)
    if (summary.expected_cash_npr, summary.qr_npr) != (close.expected_cash_npr, close.qr_npr):
        raise ProblemError(
            status_code=409,
            code="day_changed",
            title="Bills or refunds arrived while you were counting; check the figures again",
        )
    # Any difference needs a reason, even NPR 5 (C4).
    if close.counted_cash_npr != summary.expected_cash_npr and not close.cash_reason:
        raise ProblemError(
            status_code=400, code="reason_required", title="Say why the cash is different"
        )
    if close.qr_merchant_npr != summary.qr_npr and not close.qr_reason:
        raise ProblemError(
            status_code=400, code="reason_required", title="Say why the QR total is different"
        )

    session.status = CashSession.Status.CLOSED
    session.closed_at = timezone.now()
    session.closed_by = user
    session.notes = {str(value): close.notes[value] for value in NOTES_NPR}
    session.coins_npr = close.coins_npr
    session.counted_cash_npr = close.counted_cash_npr
    session.expected_cash_npr = summary.expected_cash_npr
    session.qr_npr = summary.qr_npr
    session.qr_merchant_npr = close.qr_merchant_npr
    session.cash_reason = close.cash_reason
    session.qr_reason = close.qr_reason
    session.save()
    audit(
        tenant=tenant,
        actor=user,
        action=AuditLog.Action.DAY_CLOSED,
        object_type="CashSession",
        object_id=str(session.pk),
        expected_cash_npr=summary.expected_cash_npr,
        counted_cash_npr=session.counted_cash_npr,
        qr_npr=summary.qr_npr,
        qr_merchant_npr=close.qr_merchant_npr,
    )
    return session


# --- Expenses paid outside the drawer (2F, Q20, Q21) ---


@dataclass(frozen=True)
class ExpenseIn:
    client_uuid: UUID
    spent_on: date
    amount_npr: int
    paid_from: str  # Expense.PaidFrom
    what_for: str  # WhatFor; empty: not grouped
    note: str


@transaction.atomic
def add_expense(*, tenant: Tenant, user: User, data: ExpenseIn) -> Expense:
    """Rent by bank, a bill paid from the owner's pocket: never in Day close. Sending the same
    `client_uuid` again changes nothing."""
    found: Expense | None = (
        Expense.objects.for_tenant(tenant).filter(client_uuid=data.client_uuid).first()
    )
    if found is not None:
        return found
    if data.spent_on > nepal_date_of(timezone.now()):
        raise ProblemError(
            status_code=400, code="validation_error", title="The date is in the future"
        )
    expense: Expense = Expense.objects.create(
        tenant=tenant,
        created_by=user,
        client_uuid=data.client_uuid,
        spent_on=data.spent_on,
        amount_npr=data.amount_npr,
        paid_from=data.paid_from,
        what_for=data.what_for,
        note=data.note.strip(),
    )
    return expense


@transaction.atomic
def reverse_expense(*, tenant: Tenant, user: User, expense_id: UUID, reason: str) -> Expense | None:
    """An expense entered wrongly: it stays, marked reversed, and no longer counts. Reversing twice
    changes nothing. None when not in this shop."""
    expense: Expense | None = (
        Expense.objects.for_tenant(tenant).select_for_update().filter(pk=expense_id).first()
    )
    if expense is None or expense.reversed_at is not None:
        return expense
    if not reason.strip():
        raise ProblemError(status_code=400, code="reason_required", title="Say why")
    expense.reversed_at = timezone.now()
    expense.reversed_by = user
    expense.reverse_reason = reason.strip()
    expense.save(update_fields=["reversed_at", "reversed_by", "reverse_reason", "updated_at"])
    return expense
