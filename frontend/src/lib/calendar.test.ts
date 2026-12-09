import { nepalTime, withDeviceTimeZone } from '@/test/time-zone';

import sharedFixtures from '../../../shared/calendar-fixtures.json';

import {
  adToBs,
  bsDateOf,
  bsToAd,
  dayIn,
  daysInMonth,
  daysSince,
  fiscalYearOf,
  formatAd,
  formatBs,
  formatDate,
  formatMonth,
  formatTime,
  isoDay,
  isoOf,
  monthNames,
  monthOf,
  nepalDateOf,
  recentMonths,
} from './calendar';

const date = (year: number, month: number, day: number) => ({ year, month, day });

describe('BS ↔ AD conversion', () => {
  // New Year (Baisakh 1) and fiscal-year start (Shrawan 1) for recent years, plus the plan's own
  // example (2083 Mangsir 15 = 1 Dec 2026). Q8 in docs/questions.md tracks checking the full month
  // table against the government calendar.
  it.each([
    [date(2080, 1, 1), date(2023, 4, 14)],
    [date(2081, 1, 1), date(2024, 4, 13)],
    [date(2082, 1, 1), date(2025, 4, 14)],
    [date(2081, 4, 1), date(2024, 7, 16)],
    [date(2082, 4, 1), date(2025, 7, 17)],
    [date(2083, 8, 15), date(2026, 12, 1)],
  ])('BS %o = AD %o', (bs, ad) => {
    expect(bsToAd(bs)).toEqual(ad);
    expect(adToBs(ad)).toEqual(bs);
  });

  it('round-trips every day from AD 2023 to 2029', () => {
    for (let i = 0; i < 6 * 366; i++) {
      const d = new Date(Date.UTC(2023, 0, 1 + i));
      const ad = date(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      expect(bsToAd(adToBs(ad))).toEqual(ad);
    }
  });

  it('rejects BS days that do not exist instead of rolling into the next month', () => {
    expect(() => bsToAd(date(2083, 8, 33))).toThrow(RangeError);
  });
});

describe('Nepal time decides the day (ADR 0008)', () => {
  const justBeforeMidnight = new Date('2026-12-01T18:14:59Z'); // 23:59:59 on 1 Dec in Nepal
  const midnight = new Date('2026-12-01T18:15:00Z'); //          00:00:00 on 2 Dec in Nepal

  it.each(['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Asia/Kathmandu'])(
    'device in %s gets the Nepal day',
    (zone) => {
      withDeviceTimeZone(zone, () => {
        expect(nepalDateOf(justBeforeMidnight)).toEqual(date(2026, 12, 1));
        expect(nepalDateOf(midnight)).toEqual(date(2026, 12, 2));
        expect(bsDateOf(justBeforeMidnight)).toEqual(date(2083, 8, 15));
        expect(bsDateOf(midnight)).toEqual(date(2083, 8, 16));
      });
    },
  );
});

describe('fiscalYearOf (Shrawan 1 to end of Ashadh)', () => {
  it('last day of Ashadh is still the old fiscal year', () => {
    const fy = fiscalYearOf(nepalTime(2026, 7, 16, 23, 59));
    expect(fy).toMatchObject({ startYearBs: 2082, label: '2082/83', code: '8283' });
    expect(fy.first).toEqual(date(2025, 7, 17));
    expect(fy.last).toEqual(date(2026, 7, 16));
  });

  it('Shrawan 1 starts the new fiscal year', () => {
    expect(fiscalYearOf(nepalTime(2026, 7, 17, 0, 0)).code).toBe('8384');
  });

  it("puts the plan's example bill date (1 Dec 2026) in FY 2083/84, not 2082/83", () => {
    expect(fiscalYearOf(nepalTime(2026, 12, 1, 10, 42)).label).toBe('2083/84');
  });

  it('crosses the BS new year without changing fiscal year', () => {
    expect(fiscalYearOf(nepalTime(2027, 4, 13)).code).toBe(
      fiscalYearOf(nepalTime(2027, 4, 15)).code,
    );
  });
});

describe('monthOf', () => {
  it('BS: Mangsir 2083 runs 17 Nov – 15 Dec 2026', () => {
    expect(monthOf(nepalTime(2026, 12, 1), 'bs')).toEqual({
      first: date(2026, 11, 17),
      last: date(2026, 12, 15),
    });
  });

  it('BS: Chaitra wraps to Baisakh of the next year', () => {
    const { last } = monthOf(nepalTime(2027, 4, 1), 'bs'); // Chaitra 2083
    expect(adToBs(last)).toMatchObject({ year: 2083, month: 12 });
    expect(adToBs({ ...last, day: last.day + 1 })).toEqual(date(2084, 1, 1));
  });

  it('AD: uses the Nepal date, so 00:30 on 1 Dec in Nepal is already December', () => {
    expect(monthOf(nepalTime(2026, 12, 1, 0, 30), 'ad')).toEqual({
      first: date(2026, 12, 1),
      last: date(2026, 12, 31),
    });
  });

  it('AD: leap February has 29 days', () => {
    expect(monthOf(nepalTime(2028, 2, 10), 'ad').last).toEqual(date(2028, 2, 29));
  });
});

describe('formatting', () => {
  const instant = nepalTime(2026, 12, 1, 10, 42);

  it('BS in English and Nepali, with either digits', () => {
    expect(formatBs(instant, { language: 'en' })).toBe('2083 Mangsir 15');
    expect(formatBs(instant, { language: 'ne' })).toBe('2083 मंसिर 15');
    expect(formatBs(instant, { language: 'ne', nepaliDigits: true })).toBe('२०८३ मंसिर १५');
  });

  it('AD in English and Nepali, with either digits', () => {
    expect(formatAd(instant, { language: 'en' })).toBe('1 Dec 2026');
    expect(formatAd(instant, { language: 'ne' })).toBe('2026 डिसेम्बर 1');
    expect(formatAd(instant, { language: 'en', nepaliDigits: true })).toBe('१ Dec २०२६');
  });

  it.each([
    ['bs', '2083 Mangsir 15'],
    ['ad', '1 Dec 2026'],
    ['both', '2083 Mangsir 15 (1 Dec 2026)'],
  ] as const)('display %s → %s', (display, expected) => {
    expect(formatDate(instant, display, { language: 'en' })).toBe(expected);
  });

  it('the time in Nepal, with either digits', () => {
    expect(formatTime(instant)).toBe('10:42');
    expect(formatTime(instant, { nepaliDigits: true })).toBe('१०:४२');
  });

  it('formats the Nepal date even on a device in another zone', () => {
    withDeviceTimeZone('America/Los_Angeles', () => {
      expect(formatDate(nepalTime(2026, 12, 2, 0, 5), 'both', { language: 'en' })).toBe(
        '2083 Mangsir 16 (2 Dec 2026)',
      );
    });
  });
});

// The same cases the backend checks (shared/calendar-fixtures.json, Phase 0b decision B6).
describe('shared calendar fixtures (frontend and backend must agree)', () => {
  it.each(sharedFixtures.cases)('$instant → $nepalDate, BS $bs, FY $fyLabel ($note)', (c) => {
    const instant = new Date(c.instant);
    const [y, m, d] = c.nepalDate.split('-').map(Number);
    expect(nepalDateOf(instant)).toEqual({ year: y, month: m, day: d });
    expect(bsDateOf(instant)).toEqual({ year: c.bs[0], month: c.bs[1], day: c.bs[2] });
    expect(fiscalYearOf(instant)).toMatchObject({ code: c.fyCode, label: c.fyLabel });
  });
});

describe('choosing a past month', () => {
  const now = nepalTime(2026, 12, 4);

  it('lists months newest first, across the new year, with no gap or overlap', () => {
    const months = recentMonths(now, 'bs', 12);
    expect(months.map((m) => formatMonth(m, 'bs', { language: 'en' })).slice(0, 9)).toEqual([
      '2083 Mangsir',
      '2083 Kartik',
      '2083 Ashwin',
      '2083 Bhadra',
      '2083 Shrawan',
      '2083 Ashadh',
      '2083 Jestha',
      '2083 Baisakh',
      '2082 Chaitra',
    ]);
    months.slice(1).forEach((month, i) => {
      expect(isoDay(month.last, 1)).toBe(isoDay(months[i]?.first ?? month.last));
    });
  });

  it('uses AD months when dates are shown in AD', () => {
    const [december, november] = recentMonths(now, 'ad', 2);
    expect(december && formatMonth(december, 'ad', { language: 'en' })).toBe('Dec 2026');
    expect(november && [isoDay(november.first), isoDay(november.last)]).toEqual([
      '2026-11-01',
      '2026-11-30',
    ]);
  });
});

it('counts days by the calendar in Nepal, not by 24 hours', () => {
  const now = nepalTime(2026, 12, 4, 0, 5);
  expect(daysSince(nepalTime(2026, 12, 4, 0, 1), now)).toBe(0);
  expect(daysSince(nepalTime(2026, 12, 3, 23, 59), now)).toBe(1);
  expect(daysSince(nepalTime(2026, 11, 4), now)).toBe(30);
});

describe('picking a day', () => {
  it('knows how long each month is, in both calendars', () => {
    expect(daysInMonth('ad', 2028, 2)).toBe(29);
    expect(daysInMonth('ad', 2026, 12)).toBe(31);
    // 2083 Mangsir 1 is 2026-11-17; Poush 1 is 2026-12-16: Mangsir has 29 days.
    expect(daysInMonth('bs', 2083, 8)).toBe(29);
    const lengths = Array.from({ length: 12 }, (_, i) => daysInMonth('bs', 2083, i + 1));
    expect(lengths.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(365);
    expect(Math.max(...lengths)).toBeLessThanOrEqual(32);
  });

  it('turns an API day into either calendar and back', () => {
    expect(dayIn('2026-12-08', 'ad')).toEqual({ year: 2026, month: 12, day: 8 });
    const bs = dayIn('2026-12-08', 'bs');
    expect(bs).toEqual({ year: 2083, month: 8, day: 22 });
    expect(isoOf(bs, 'bs')).toBe('2026-12-08');
    expect(isoOf({ year: 2026, month: 1, day: 31 }, 'ad')).toBe('2026-01-31');
    expect(monthNames('bs', 'en')[7]).toBe('Mangsir');
  });
});
