import json
from datetime import date, datetime
from pathlib import Path
from typing import Any

import pytest

from apps.core.bsdate import (
    BsDate,
    bs_date_of,
    day_label,
    fiscal_year_of,
    month_label,
    nepal_date_of,
)

FIXTURES = Path(__file__).resolve().parents[4] / "shared" / "calendar-fixtures.json"
CASES: list[dict[str, Any]] = json.loads(FIXTURES.read_text())["cases"]


@pytest.mark.parametrize("case", CASES, ids=[c["note"] for c in CASES])
def test_matches_the_shared_fixtures(case: dict[str, Any]) -> None:
    """Same cases as the frontend's calendar tests: both sides must agree."""
    instant = datetime.fromisoformat(case["instant"])
    assert nepal_date_of(instant) == date.fromisoformat(case["nepalDate"])
    assert bs_date_of(instant) == BsDate(*case["bs"])
    fy = fiscal_year_of(instant)
    assert (fy.code, fy.label) == (case["fyCode"], case["fyLabel"])


def test_refuses_naive_datetimes() -> None:
    with pytest.raises(ValueError, match="timezone-aware"):
        nepal_date_of(datetime(2026, 12, 1, 10, 42))  # noqa: DTZ001 (that is the point)


def test_days_and_months_are_named_as_the_app_names_them() -> None:
    day = date(2026, 12, 1)  # 2083 Mangsir 15
    assert day_label(day, "bs", "en") == "2083 Mangsir 15"
    assert day_label(day, "bs", "ne") == "2083 मंसिर 15"
    assert day_label(day, "ad", "en") == "1 Dec 2026"
    assert month_label(day, "bs", "en") == "2083 Mangsir"
    assert month_label(day, "ad", "en") == "Dec 2026"
    assert month_label(day, "ad", "ne") == "2026 डिसेम्बर"
