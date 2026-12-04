"""Bikram Sambat dates and Nepal's fiscal year, always worked out in Nepal time (ADR 0008).

The frontend has the same rules in src/lib/calendar.ts; both are tested against
shared/calendar-fixtures.json so they can never disagree (Phase 0b decision B6).
"""

from dataclasses import dataclass
from datetime import date, datetime, time
from zoneinfo import ZoneInfo

import nepali_datetime

NEPAL = ZoneInfo("Asia/Kathmandu")
SHRAWAN = 4  # first month of the fiscal year


@dataclass(frozen=True)
class BsDate:
    year: int
    month: int  # 1 = Baisakh … 12 = Chaitra
    day: int


@dataclass(frozen=True)
class FiscalYear:
    start_year_bs: int  # 2083 for FY 2083/84
    label: str  # "2083/84"
    code: str  # "8384", used in bill numbers (plan §8.2)


def nepal_date_of(instant: datetime) -> date:
    """The calendar date in Nepal at this instant. Naive datetimes are refused (zone unknown)."""
    if instant.tzinfo is None:
        raise ValueError("instant must be timezone-aware")
    return instant.astimezone(NEPAL).date()


def nepal_midnight(day: date) -> datetime:
    """The instant this day starts in Nepal."""
    return datetime.combine(day, time.min, tzinfo=NEPAL)


def to_bs(ad: date) -> BsDate:
    bs = nepali_datetime.date.from_datetime_date(ad)
    return BsDate(bs.year, bs.month, bs.day)


def bs_date_of(instant: datetime) -> BsDate:
    return to_bs(nepal_date_of(instant))


def fiscal_year_of(instant: datetime) -> FiscalYear:
    """Nepal's fiscal year (Shrawan 1 to the end of Ashadh) containing this instant."""
    bs = bs_date_of(instant)
    start = bs.year if bs.month >= SHRAWAN else bs.year - 1
    end = start + 1
    return FiscalYear(start, f"{start}/{end % 100:02d}", f"{start % 100:02d}{end % 100:02d}")
