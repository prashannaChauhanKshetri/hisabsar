import re
from io import StringIO

import pytest
from django.core.management import CommandError, call_command

from apps.accounts.models import Membership, User
from apps.catalog.models import Category
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Tenant

pytestmark = pytest.mark.django_db

ARGS = ["--slug", "Pasal", "--name", "Pasal", "--owner-email", "Hari@Example.com",
        "--owner-name", "Hari Bahadur"]  # fmt: skip


def test_create_shop_prints_a_working_password_once_and_refuses_a_second_run() -> None:
    out = StringIO()
    call_command("create_shop", *ARGS, "--starter", stdout=out)

    password = re.search(r"Password: (\S+)", out.getvalue())
    assert password is not None
    owner = User.objects.get(email="hari@example.com")
    assert owner.check_password(password.group(1))
    shop = Tenant.objects.get(slug="pasal")
    with tenant_context(shop):
        assert Membership.objects.for_tenant(shop).get(user=owner).role.name == "Owner"
        assert Category.objects.for_tenant(shop).count() == 3

    with pytest.raises(CommandError, match="already exists"):
        call_command("create_shop", *ARGS, stdout=StringIO())
    assert owner.check_password(password.group(1))  # untouched


@pytest.mark.parametrize("slug", ["www", "bad-", "two.parts"])
def test_create_shop_refuses_an_address_that_cannot_be_a_shop(slug: str) -> None:
    args = [*ARGS]
    args[1] = slug
    with pytest.raises(CommandError, match="cannot be a shop address"):
        call_command("create_shop", *args, stdout=StringIO())
    assert not Tenant.objects.exists()
