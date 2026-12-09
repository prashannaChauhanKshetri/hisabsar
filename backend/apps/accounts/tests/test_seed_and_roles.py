import pytest
from django.core.exceptions import ValidationError
from django.core.management import call_command

from apps.accounts import permission_codes
from apps.accounts.models import Membership, Role, User
from apps.cashbook.models import CashMovement, Expense
from apps.catalog.models import Category, OptionValue
from apps.inventory.models import StockAdjustment, StockCount, StockMovement
from apps.parties.models import CustomerLedgerEntry
from apps.parties.selectors import customers
from apps.purchasing.models import Purchase, Supplier
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Outlet, Register, Tenant

pytestmark = pytest.mark.django_db


def test_seed_creates_the_demo_shop_and_can_run_twice() -> None:
    call_command("seed_demo", verbosity=0)
    call_command("seed_demo", verbosity=0)  # idempotent: updates, never duplicates

    femina = Tenant.objects.get(slug="femina")
    owner = User.objects.get(email="owner@femina.test")
    assert owner.check_password("femina-demo-2083")
    with tenant_context(femina):
        assert Outlet.objects.for_tenant(femina).count() == 1
        assert list(
            Register.objects.for_tenant(femina).values_list("code", flat=True).order_by("code")
        ) == [
            "R1",
            "R2",
        ]
        membership = Membership.objects.for_tenant(femina).select_related("role").get(user=owner)
        assert membership.role.name == "Owner"
        assert set(membership.role.permissions) == set(permission_codes.ALL)
        sizes = OptionValue.objects.for_tenant(femina).filter(kind="size")
        assert list(sizes.values_list("value", flat=True))[:3] == ["S", "M", "L"]
        assert OptionValue.objects.for_tenant(femina).filter(kind="colour").count() == 6
        assert list(Category.objects.for_tenant(femina).values_list("name", flat=True)) == [
            "Indian Kurtha",
            "Pakistani Kurtha",
            "Pathani Kurtha",
        ]


def test_roles_accept_only_known_permission_codes() -> None:
    role = Role(
        tenant=Tenant(slug="x", name="x"), name="Cashier", permissions=["sales.create", "fly"]
    )
    with pytest.raises(ValidationError, match="fly"):
        role.clean()


def test_emails_are_one_account_whatever_the_case() -> None:
    User.objects.create_user("Owner@Femina.TEST", "a-long-password", full_name="X")
    assert User.objects.filter(email="owner@femina.test").count() == 1


def test_the_sample_trade_tells_each_items_story_in_order() -> None:
    """`make sample`: opening stock comes first in every item's history, and nothing goes below
    zero, so the Stock screen's running balance reads true. A correction and a count are there."""
    call_command("seed_demo", verbosity=0)
    call_command("seed_sample", verbosity=0)
    femina = Tenant.objects.get(slug="femina")
    with tenant_context(femina):
        balance: dict[object, int] = {}
        first_kind: dict[object, str] = {}
        movements = StockMovement.objects.for_tenant(femina).order_by("occurred_at", "id")
        for m in movements:
            first_kind.setdefault(m.variant_id, m.kind)
            balance[m.variant_id] = balance.get(m.variant_id, 0) + m.qty_delta
            assert balance[m.variant_id] >= 0, f"{m.kind} at {m.occurred_at} goes below zero"
        assert set(first_kind.values()) == {"OPENING"}
        assert StockAdjustment.objects.for_tenant(femina).get().note == "Stain on the front"
        assert StockCount.objects.for_tenant(femina).get().note == "Pathani shelf"
        purchases = Purchase.objects.for_tenant(femina)
        assert purchases.count() == 5
        cancelled = purchases.get(status="CANCELLED")
        assert cancelled.cancel_reason == "Entered the wrong design"
        assert purchases.filter(ref_no=cancelled.ref_no, status="POSTED").exists()
        owed = {s.name: s.balance_npr for s in Supplier.objects.for_tenant(femina)}
        assert owed["Kathmandu Kurtha Wholesale"] > 0  # on credit, part paid since
        assert owed["Surat Kapada Bhandar"] > 0  # one bill part paid
        # Customers (2D): one overdue, some still owing, some paid up; every balance agrees
        # with the customer's statement.
        found = {c.name: c for c in customers(femina)}
        assert len(found) == 6
        overdue = [n for n, c in found.items() if getattr(c, "overdue_npr", 0) > 0]  # annotated
        assert overdue == ["Kamala Khatri"]
        assert found["Anita Chaudhary"].balance_npr == 0  # paid it all back by QR
        assert found["Rekha Tharu"].balance_npr == 0  # never on credit
        assert found["Gita Thapa"].balance_npr > 0  # paid part today
        kinds = set(CustomerLedgerEntry.objects.for_tenant(femina).values_list("kind", flat=True))
        assert kinds == {"CREDIT", "RETURN", "PAYMENT"}
        for c in found.values():
            last = (
                CustomerLedgerEntry.objects.for_tenant(femina)
                .filter(customer=c)
                .order_by("-created_at", "-id")
                .first()
            )
            assert (last.balance_after_npr if last else 0) == c.balance_npr, c.name
        # Expenses (2F): from the drawer and outside it, grouped or not, and one reversed.
        outside = Expense.objects.for_tenant(femina)
        assert set(outside.values_list("paid_from", flat=True)) == {"BANK", "QR", "OWNER"}
        assert outside.exclude(reversed_at=None).get().reverse_reason == "Typed 900 for 9,000"
        drawer = CashMovement.objects.for_tenant(femina).filter(kind="EXPENSE")
        assert set(drawer.values_list("what_for", flat=True)) == {"TEA", "TRANSPORT", ""}
