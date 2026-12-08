import pytest
from django.core.exceptions import ValidationError
from django.core.management import call_command

from apps.accounts import permission_codes
from apps.accounts.models import Membership, Role, User
from apps.catalog.models import Category, OptionValue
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
