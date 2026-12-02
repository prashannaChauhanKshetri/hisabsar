"""HasPerm: the check every Phase 1 view will declare (plan §10.1)."""

from types import SimpleNamespace
from typing import Any

import pytest
from rest_framework.exceptions import NotAuthenticated
from rest_framework.views import APIView

from apps.accounts.permissions import HasPerm, IsMember

VIEW = APIView()


def _request_with(permissions: list[str] | None) -> Any:
    """A request whose membership lookup is already done (membership_of caches it)."""
    membership = (
        None
        if permissions is None
        else SimpleNamespace(role=SimpleNamespace(permissions=permissions))
    )
    return SimpleNamespace(_hs_membership=membership, user=None, tenant=None)


def test_allows_only_roles_holding_the_code() -> None:
    can_sell = HasPerm("sales.create")()
    assert can_sell.has_permission(_request_with(["sales.create", "catalog.view"]), view=VIEW)
    assert not can_sell.has_permission(_request_with(["catalog.view"]), view=VIEW)


def test_no_membership_in_this_shop_is_refused() -> None:
    assert not HasPerm("sales.create")().has_permission(_request_with(None), view=VIEW)
    with pytest.raises(NotAuthenticated):
        IsMember().has_permission(_request_with(None), view=VIEW)


def test_names_itself_after_the_code() -> None:
    assert HasPerm("reports.view").__name__ == "HasPerm(reports.view)"
