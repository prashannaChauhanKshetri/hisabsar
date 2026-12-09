"""What a day at the counter adds up to (1E). Reads bills and refunds; copies nothing."""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any, Literal
from uuid import UUID

from django.db.models import Count, OuterRef, Q, QuerySet, Subquery, Sum, Value
from django.db.models.functions import Coalesce, Now

from apps.core.bsdate import nepal_date_of, nepal_midnight
from apps.parties.models import CustomerPayment, PaymentMethod
from apps.purchasing.models import SupplierPayment
from apps.sales.models import Payment, Refund, Sale
from apps.tenancy.models import Register, Tenant

from .models import CashMovement, CashSession, Expense


@dataclass(frozen=True)
class DaySummary:
    float_npr: int
    cash_sales_npr: int
    qr_sales_npr: int
    cash_refunds_npr: int
    qr_refunds_npr: int
    cash_in_npr: int
    cash_out_npr: int
    expenses_npr: int
    credit_sales_npr: int  # left on credit: not money, shown for the record (2D)
    credit_received_cash_npr: int  # credit paid back in cash at this counter (Q8)
    credit_received_qr_npr: int  # and by QR, which the merchant app also shows
    bills: int
    late_bills: int  # made before the day began, but reached the server during it

    @property
    def expected_cash_npr(self) -> int:
        """What the drawer should hold. Change is already out: a cash payment is the bill's part."""
        return (
            self.float_npr
            + self.cash_sales_npr
            - self.cash_refunds_npr
            + self.credit_received_cash_npr
            + self.cash_in_npr
            - self.cash_out_npr
            - self.expenses_npr
        )

    @property
    def qr_npr(self) -> int:
        """To compare with the merchant app. Exchange payments are not money (ADR 0015)."""
        return self.qr_sales_npr - self.qr_refunds_npr + self.credit_received_qr_npr


def open_day(tenant: Tenant, register: Register) -> CashSession | None:
    session: CashSession | None = (
        CashSession.objects.for_tenant(tenant)
        .select_related("created_by", "register")
        .filter(register=register, status=CashSession.Status.OPEN)
        .first()
    )
    return session


def day(tenant: Tenant, day_id: Any) -> CashSession | None:
    session: CashSession | None = (
        CashSession.objects.for_tenant(tenant)
        .select_related("created_by", "closed_by", "register")
        .filter(pk=day_id)
        .first()
    )
    return session


def closed_days(tenant: Tenant, register: Register | None = None) -> QuerySet[CashSession]:
    """Earlier days, for the list: their figures were kept when they closed, so no sums here."""
    days = (
        CashSession.objects.for_tenant(tenant)
        .select_related("closed_by", "register")
        .filter(status=CashSession.Status.CLOSED)
    )
    return days.filter(register=register) if register is not None else days


def movements(tenant: Tenant, session: CashSession) -> list[CashMovement]:
    return list(
        CashMovement.objects.for_tenant(tenant)
        .select_related("created_by")
        .filter(session=session)
        .order_by("occurred_at", "id")
    )


def _window(session: CashSession, prefix: str = "") -> Q:
    """Rows that reached the server during the day (server clock, so late bills count today)."""
    window = Q(**{f"{prefix}created_at__gt": session.counts_from})
    if session.closed_at is not None:
        window &= Q(**{f"{prefix}created_at__lte": session.closed_at})
    return window


def _by_method(rows: Any) -> dict[str, int]:
    return {row["method"]: row["total"] or 0 for row in rows}


def day_summary(tenant: Tenant, session: CashSession) -> DaySummary:
    register = session.register_id
    paid = _by_method(
        Payment.objects.for_tenant(tenant)
        .filter(_window(session, "sale__"), sale__register=register)
        .values("method")
        .annotate(total=Sum("amount_npr"))
    )
    # Cancels, returns and exchange differences, wherever they were done, from this counter's bills.
    refunded = _by_method(
        Refund.objects.for_tenant(tenant)
        .filter(_window(session), sale__register=register)
        .values("method")
        .annotate(total=Sum("amount_npr"))
    )
    moved = {
        row["kind"]: row["total"] or 0
        for row in CashMovement.objects.for_tenant(tenant)
        .filter(session=session)
        .values("kind")
        .annotate(total=Sum("amount_npr"))
    }
    # Credit paid back at this counter. A reversal takes it off only while the day is open: a closed
    # day never changes (2D §6.4).
    not_reversed = Q(reversed_at=None)
    if session.closed_at is not None:
        not_reversed |= Q(reversed_at__gt=session.closed_at)
    received = _by_method(
        CustomerPayment.objects.for_tenant(tenant)
        .filter(_window(session), not_reversed, register=register)
        .values("method")
        .annotate(total=Sum("amount_npr"))
    )
    bills = (
        Sale.objects.for_tenant(tenant)
        .filter(_window(session), register=register)
        .aggregate(all=Count("id"), late=Count("id", filter=Q(billed_at__lt=session.counts_from)))
    )
    return DaySummary(
        float_npr=session.opening_float_npr,
        cash_sales_npr=paid.get(Payment.Method.CASH, 0),
        qr_sales_npr=paid.get(Payment.Method.QR_STATIC, 0),
        cash_refunds_npr=refunded.get(Payment.Method.CASH, 0),
        qr_refunds_npr=refunded.get(Payment.Method.QR_STATIC, 0),
        cash_in_npr=moved.get(CashMovement.Kind.CASH_IN, 0),
        cash_out_npr=moved.get(CashMovement.Kind.CASH_OUT, 0),
        expenses_npr=moved.get(CashMovement.Kind.EXPENSE, 0),
        credit_sales_npr=paid.get(Payment.Method.CREDIT, 0)
        - refunded.get(Payment.Method.CREDIT, 0),
        credit_received_cash_npr=received.get(PaymentMethod.CASH, 0),
        credit_received_qr_npr=received.get(PaymentMethod.QR, 0),
        bills=bills["all"],
        late_bills=bills["late"],
    )


# --- The cash book (2F): every counter-day of a period, its steps, expenses, supplier payments ---


def _total(rows: QuerySet[Any]) -> Coalesce:
    """The sum of `amount_npr` of the rows a subquery finds, 0 when none."""
    summed = rows.order_by().values("tenant").annotate(total=Sum("amount_npr")).values("total")
    return Coalesce(Subquery(summed[:1]), Value(0))


def _in_day(prefix: str = "") -> dict[str, Any]:
    """Rows that reached the server during the outer day (as `_window`, for many days at once)."""
    return {
        f"{prefix}created_at__gt": OuterRef("counts_from"),
        f"{prefix}created_at__lte": OuterRef("until"),
    }


def _days_between(first: date, last: date) -> Q:
    return Q(
        opened_at__gte=nepal_midnight(first), opened_at__lt=nepal_midnight(last + timedelta(1))
    )


@dataclass(frozen=True)
class BookRow:
    """One counter-day: what came into and went out of the drawer, and what was counted."""

    id: UUID
    day: date  # the Nepal day it opened
    register_code: str
    status: str
    float_npr: int
    cash_sales_npr: int
    cash_refunds_npr: int
    credit_received_cash_npr: int
    cash_in_npr: int
    cash_out_npr: int
    expenses_npr: int
    expected_cash_npr: int
    counted_cash_npr: int | None  # None while open
    difference_npr: int | None  # counted less expected
    cash_reason: str
    # Counted at close, less the next day's float at this counter: taken or banked by the owner
    # (Q19). None until that counter opens again.
    left_npr: int | None
    closed_by: str


@dataclass(frozen=True)
class BookTotal:
    cash_sales_npr: int
    cash_refunds_npr: int
    credit_received_cash_npr: int
    cash_in_npr: int
    cash_out_npr: int
    expenses_npr: int
    difference_npr: int
    left_npr: int


@dataclass(frozen=True)
class SupplierPaid:
    id: UUID
    paid_on: date
    supplier: str
    method: str
    amount_npr: int
    note: str


@dataclass(frozen=True)
class CashBook:
    rows: list[BookRow]
    total: BookTotal
    supplier_payments: list[SupplierPaid]
    supplier_payments_npr: int


def _book_days(tenant: Tenant, days: QuerySet[CashSession]) -> list[BookRow]:
    """Every figure in one query: each a sum over the day's window, as day_summary counts it."""
    cash = Payment.Method.CASH
    moved = CashMovement.objects.for_tenant(tenant).filter(session=OuterRef("pk"))
    found = (
        days.select_related("register", "closed_by")
        .annotate(until=Coalesce("closed_at", Now()))
        .annotate(
            cash_sales=_total(
                Payment.objects.for_tenant(tenant).filter(
                    method=cash, sale__register=OuterRef("register"), **_in_day("sale__")
                )
            ),
            cash_refunds=_total(
                Refund.objects.for_tenant(tenant).filter(
                    method=cash, sale__register=OuterRef("register"), **_in_day()
                )
            ),
            credit_received=_total(
                CustomerPayment.objects.for_tenant(tenant).filter(
                    Q(reversed_at=None) | Q(reversed_at__gt=OuterRef("closed_at")),
                    method=PaymentMethod.CASH,
                    register=OuterRef("register"),
                    **_in_day(),
                )
            ),
            cash_in=_total(moved.filter(kind=CashMovement.Kind.CASH_IN)),
            cash_out=_total(moved.filter(kind=CashMovement.Kind.CASH_OUT)),
            expenses=_total(moved.filter(kind=CashMovement.Kind.EXPENSE)),
            next_float=Subquery(
                CashSession.objects.for_tenant(tenant)
                # The counter's next day counts from the moment this one closed.
                .filter(register=OuterRef("register"), counts_from=OuterRef("closed_at"))
                .values("opening_float_npr")[:1]
            ),
        )
        .order_by("opened_at", "register__code", "counts_from")
    )
    rows = []
    for d in found:
        closed = d.status == CashSession.Status.CLOSED
        worked_out = (
            d.opening_float_npr
            + d.cash_sales
            - d.cash_refunds
            + d.credit_received
            + d.cash_in
            - d.cash_out
            - d.expenses
        )
        # A closed day keeps what it expected when counted (the same, as bills are append-only).
        expected = d.expected_cash_npr if closed and d.expected_cash_npr is not None else worked_out
        counted = d.counted_cash_npr if closed else None
        rows.append(
            BookRow(
                id=d.pk,
                day=nepal_date_of(d.opened_at),
                register_code=d.register.code,
                status=d.status,
                float_npr=d.opening_float_npr,
                cash_sales_npr=d.cash_sales,
                cash_refunds_npr=d.cash_refunds,
                credit_received_cash_npr=d.credit_received,
                cash_in_npr=d.cash_in,
                cash_out_npr=d.cash_out,
                expenses_npr=d.expenses,
                expected_cash_npr=expected,
                counted_cash_npr=counted,
                difference_npr=None if counted is None else counted - expected,
                cash_reason=d.cash_reason,
                left_npr=(
                    counted - d.next_float
                    if counted is not None and d.next_float is not None
                    else None
                ),
                closed_by=d.closed_by.full_name if d.closed_by else "",
            )
        )
    return rows


def cash_book(tenant: Tenant, first: date, last: date) -> CashBook:
    """Counter-days opened in the period, oldest first, and what was paid to suppliers in it
    (apart: never from the drawer, Q4 and Q9). 2 queries."""
    rows = _book_days(
        tenant, CashSession.objects.for_tenant(tenant).filter(_days_between(first, last))
    )
    paid = [
        SupplierPaid(
            id=p.pk,
            paid_on=p.paid_on,
            supplier=p.supplier.name,
            method=p.method,
            amount_npr=p.amount_npr,
            note=p.note,
        )
        for p in SupplierPayment.objects.for_tenant(tenant)
        .select_related("supplier")
        .filter(paid_on__range=(first, last), reversed_at=None)
        .order_by("paid_on", "created_at")
    ]

    def add(name: str) -> int:
        return sum(getattr(r, name) or 0 for r in rows)

    return CashBook(
        rows=rows,
        total=BookTotal(
            cash_sales_npr=add("cash_sales_npr"),
            cash_refunds_npr=add("cash_refunds_npr"),
            credit_received_cash_npr=add("credit_received_cash_npr"),
            cash_in_npr=add("cash_in_npr"),
            cash_out_npr=add("cash_out_npr"),
            expenses_npr=add("expenses_npr"),
            difference_npr=add("difference_npr"),
            left_npr=add("left_npr"),
        ),
        supplier_payments=paid,
        supplier_payments_npr=sum(p.amount_npr for p in paid),
    )


StepKind = Literal["OPEN", "SALE", "REFUND", "CREDIT_RECEIVED", "CASH_IN", "CASH_OUT", "EXPENSE"]


@dataclass(frozen=True)
class Step:
    at: datetime  # when it happened, on the device's clock
    kind: StepKind
    detail: str  # the bill's number, the customer, or the note
    what_for: str
    amount_npr: int  # into the drawer; negative when out
    running_npr: int  # what the drawer should hold after it


@dataclass(frozen=True)
class BookDay:
    row: BookRow
    steps: list[Step] = field(default_factory=list)


def book_day(tenant: Tenant, session: CashSession) -> BookDay:
    """A counter-day's cash steps in time order, with what the drawer should hold after each.
    Only cash: QR and credit never touch the drawer. 6 queries."""
    row = _book_days(tenant, CashSession.objects.for_tenant(tenant).filter(pk=session.pk))[0]
    register = session.register_id
    found: list[tuple[datetime, StepKind, str, str, int]] = [
        (session.opened_at, "OPEN", "", "", session.opening_float_npr)
    ]
    found += [
        (p.sale.billed_at, "SALE", p.sale.bill_no, "", p.amount_npr)
        for p in Payment.objects.for_tenant(tenant)
        .select_related("sale")
        .filter(_window(session, "sale__"), sale__register=register, method=Payment.Method.CASH)
    ]
    found += [
        (r.created_at, "REFUND", r.sale.bill_no, "", -r.amount_npr)
        for r in Refund.objects.for_tenant(tenant)
        .select_related("sale")
        .filter(_window(session), sale__register=register, method=Payment.Method.CASH)
    ]
    not_reversed = Q(reversed_at=None)
    if session.closed_at is not None:
        not_reversed |= Q(reversed_at__gt=session.closed_at)
    found += [
        (c.received_at, "CREDIT_RECEIVED", c.customer.name, "", c.amount_npr)
        for c in CustomerPayment.objects.for_tenant(tenant)
        .select_related("customer")
        .filter(_window(session), not_reversed, register=register, method=PaymentMethod.CASH)
    ]
    kinds: dict[str, tuple[StepKind, int]] = {
        CashMovement.Kind.CASH_IN: ("CASH_IN", 1),
        CashMovement.Kind.CASH_OUT: ("CASH_OUT", -1),
        CashMovement.Kind.EXPENSE: ("EXPENSE", -1),
    }
    for m in movements(tenant, session):
        kind, sign = kinds[m.kind]
        found.append((m.occurred_at, kind, m.note, m.what_for, sign * m.amount_npr))
    # A bill made offline before the day opened still counts in it: listed at the opening.
    found.sort(key=lambda s: (max(s[0], session.opened_at), s[1] != "OPEN"))
    running = 0
    steps = []
    for at, kind, label, what_for, amount in found:
        running += amount
        steps.append(Step(at, kind, label, what_for, amount, running))
    return BookDay(row=row, steps=steps)


@dataclass(frozen=True)
class ExpenseRow:
    id: UUID
    day: date
    paid_from: str  # DRAWER, or Expense.PaidFrom
    what_for: str  # empty: not grouped
    amount_npr: int
    note: str
    register_code: str  # the drawer's counter
    by: str
    reversed_at: datetime | None
    reversed_by: str
    reverse_reason: str


@dataclass(frozen=True)
class WhatForTotal:
    what_for: str  # empty: not grouped
    amount_npr: int


@dataclass(frozen=True)
class Expenses:
    rows: list[ExpenseRow]  # newest first, reversed ones too
    total_npr: int  # not reversed
    drawer_npr: int
    outside_npr: int
    by_what_for: list[WhatForTotal]  # largest first


def expense_row(e: Expense) -> ExpenseRow:
    """An expense paid outside the drawer, as the list shows it."""
    return ExpenseRow(
        id=e.pk,
        day=e.spent_on,
        paid_from=e.paid_from,
        what_for=e.what_for,
        amount_npr=e.amount_npr,
        note=e.note,
        register_code="",
        by=e.created_by.full_name if e.created_by else "",
        reversed_at=e.reversed_at,
        reversed_by=e.reversed_by.full_name if e.reversed_by else "",
        reverse_reason=e.reverse_reason,
    )


def expenses(tenant: Tenant, first: date, last: date) -> Expenses:
    """Expenses paid in the period, from a drawer (Q18) or outside it (Q20). 2 queries."""
    since, until = nepal_midnight(first), nepal_midnight(last + timedelta(1))
    found: list[tuple[datetime, ExpenseRow]] = []
    for m in (
        CashMovement.objects.for_tenant(tenant)
        .select_related("created_by", "session__register")
        .filter(kind=CashMovement.Kind.EXPENSE, occurred_at__gte=since, occurred_at__lt=until)
    ):
        found.append(
            (
                m.occurred_at,
                ExpenseRow(
                    id=m.pk,
                    day=nepal_date_of(m.occurred_at),
                    paid_from="DRAWER",
                    what_for=m.what_for,
                    amount_npr=m.amount_npr,
                    note=m.note,
                    register_code=m.session.register.code,
                    by=m.created_by.full_name if m.created_by else "",
                    reversed_at=None,
                    reversed_by="",
                    reverse_reason="",
                ),
            )
        )
    found += [
        (e.created_at, expense_row(e))  # within its day: when it was entered
        for e in Expense.objects.for_tenant(tenant)
        .select_related("created_by", "reversed_by")
        .filter(spent_on__range=(first, last))
    ]
    found.sort(key=lambda f: (f[1].day, f[0]), reverse=True)
    rows = [row for _, row in found]
    counted = [r for r in rows if r.reversed_at is None]
    groups: dict[str, int] = defaultdict(int)
    for r in counted:
        groups[r.what_for] += r.amount_npr
    drawer = sum(r.amount_npr for r in counted if r.paid_from == "DRAWER")
    total = sum(r.amount_npr for r in counted)
    return Expenses(
        rows=rows,
        total_npr=total,
        drawer_npr=drawer,
        outside_npr=total - drawer,
        by_what_for=[
            WhatForTotal(k, v)
            for k, v in sorted(groups.items(), key=lambda g: (-g[1], g[0] == "", g[0]))
        ],
    )
