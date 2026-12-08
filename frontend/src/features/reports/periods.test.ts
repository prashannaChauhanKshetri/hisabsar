import { describe, expect, it } from 'vitest';

import { daysBetween, defaultBy, periodProblem, presetDays } from './periods';

// 2026-12-09 10:00 in Nepal: 2083 Mangsir 23. Mangsir 1 is 2026-11-17; Kartik ran 2026-10-18 to
// 2026-11-16; the fiscal year 2083/84 began on Shrawan 1, 2026-07-17.
const NOW = new Date('2026-12-09T04:15:00Z');

describe('report periods', () => {
  it('today, the last 7 days, this month and last month, in BS', () => {
    expect(presetDays('today', NOW, 'bs')).toEqual({
      firstDay: '2026-12-09',
      lastDay: '2026-12-09',
    });
    expect(presetDays('week', NOW, 'bs')).toEqual({
      firstDay: '2026-12-03',
      lastDay: '2026-12-09',
    });
    expect(presetDays('month', NOW, 'bs')).toEqual({
      firstDay: '2026-11-17',
      lastDay: '2026-12-09',
    });
    expect(presetDays('lastMonth', NOW, 'bs')).toEqual({
      firstDay: '2026-10-18',
      lastDay: '2026-11-16',
    });
  });

  it('months follow the calendar the device shows; the fiscal year is always BS', () => {
    expect(presetDays('month', NOW, 'ad')).toEqual({
      firstDay: '2026-12-01',
      lastDay: '2026-12-09',
    });
    expect(presetDays('lastMonth', NOW, 'ad')).toEqual({
      firstDay: '2026-11-01',
      lastDay: '2026-11-30',
    });
    expect(presetDays('year', NOW, 'ad')).toEqual({
      firstDay: '2026-07-17',
      lastDay: '2026-12-09',
    });
    expect(defaultBy('year')).toBe('month');
    expect(defaultBy('month')).toBe('day');
  });

  it('a chosen period runs forward, at most 366 days, and not into the future', () => {
    expect(daysBetween({ firstDay: '2026-12-01', lastDay: '2026-12-09' })).toBe(9);
    expect(periodProblem({ firstDay: '2026-12-09', lastDay: '2026-12-01' }, NOW)).toBe('order');
    expect(periodProblem({ firstDay: '2025-12-01', lastDay: '2026-12-09' }, NOW)).toBe('long');
    expect(periodProblem({ firstDay: '2026-12-01', lastDay: '2026-12-10' }, NOW)).toBe('future');
    expect(periodProblem({ firstDay: '2025-12-09', lastDay: '2026-12-09' }, NOW)).toBeNull();
  });
});
