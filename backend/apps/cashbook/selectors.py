"""What a day at the counter adds up to (1E). Reads bills and refunds; copies nothing."""

from dataclasses import dataclass
from typing import Any

from django.db.models import Count, Q, QuerySet, Sum

from apps.parties.models import CustomerPayment, PaymentMethod
from apps.sales.models import Payment, Refund, Sale
from apps.tenancy.models import Register, Tenant

from .models import CashMovement, CashSession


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
