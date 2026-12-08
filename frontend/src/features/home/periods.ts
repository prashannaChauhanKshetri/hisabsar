import { type Calendar, type CalendarDate, isoDay, monthOf, nepalDateOf } from '@/lib/calendar';

export const PERIODS = ['today', 'yesterday', 'week', 'month'] as const;
export type PeriodKey = (typeof PERIODS)[number];

/** Keys on a desktop keyboard: T, Y, W, M. */
export const PERIOD_KEYS: Record<PeriodKey, string> = {
  today: 't',
  yesterday: 'y',
  week: 'w',
  month: 'm',
};

export interface HomePeriod {
  /** First and last day, both included, as the API takes them (`2026-12-08`). */
  firstDay: string;
  lastDay: string;
  /** How many days it covers: what the figures are compared with is as long, just before. */
  days: number;
}

function dayNumber({ year, month, day }: CalendarDate): number {
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

/** Today, yesterday, the last 7 days and this month (BS or AD, as the device shows dates). */
export function homePeriod(key: PeriodKey, now: Date, calendar: Calendar): HomePeriod {
  const today = nepalDateOf(now);
  if (key === 'today') return { firstDay: isoDay(today), lastDay: isoDay(today), days: 1 };
  if (key === 'yesterday') {
    return { firstDay: isoDay(today, -1), lastDay: isoDay(today, -1), days: 1 };
  }
  if (key === 'week') return { firstDay: isoDay(today, -6), lastDay: isoDay(today), days: 7 };
  // This month so far: the days to come have no sales yet and would halve the comparison.
  const { first } = monthOf(now, calendar);
  return {
    firstDay: isoDay(first),
    lastDay: isoDay(today),
    days: dayNumber(today) - dayNumber(first) + 1,
  };
}

export interface Change {
  direction: 'up' | 'down' | 'same';
  /** Whole percent, rounded half up. */
  percent: number;
}

/** How a figure moved since the period before; null when there was nothing before to compare. */
export function changeOf(current: number, previous: number): Change | null {
  if (previous <= 0) return null;
  const percent = Math.round((Math.abs(current - previous) * 100) / previous);
  if (percent === 0) return { direction: 'same', percent: 0 };
  return { direction: current > previous ? 'up' : 'down', percent };
}

/** Whole percent of `part` in `whole`, for "Cash 62%". */
export function shareOf(part: number, whole: number): number {
  return whole > 0 ? Math.round((Math.max(part, 0) * 100) / whole) : 0;
}

/** A round top for the chart's scale, at least `value` and not much more: 60,000 for 59,580. */
export function niceCeiling(value: number): number {
  if (value <= 0) return 0;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * power >= value) ?? 10;
  return step * power;
}
