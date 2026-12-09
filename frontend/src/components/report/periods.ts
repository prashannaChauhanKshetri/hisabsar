import {
  type Calendar,
  fiscalYearOf,
  isoDay,
  monthOf,
  nepalDateOf,
  recentMonths,
} from '@/lib/calendar';

export const PRESETS = ['today', 'week', 'month', 'lastMonth', 'year', 'custom'] as const;
export type Preset = (typeof PRESETS)[number];
export type By = 'day' | 'month';

/** The API takes at most this many days at a time (a fiscal year is 365 or 366). */
export const MAX_DAYS = 366;

export interface Days {
  /** First and last day, both included, as the API takes them (`2026-12-08`). */
  firstDay: string;
  lastDay: string;
}

/**
 * The days of a preset, in the device's calendar: this month is Mangsir 1 to today in BS. The
 * fiscal year is always BS (Shrawan 1 to today), as bill numbers count it.
 */
export function presetDays(preset: Exclude<Preset, 'custom'>, now: Date, calendar: Calendar): Days {
  const today = isoDay(nepalDateOf(now));
  switch (preset) {
    case 'today':
      return { firstDay: today, lastDay: today };
    case 'week':
      return { firstDay: isoDay(nepalDateOf(now), -6), lastDay: today };
    case 'month':
      return { firstDay: isoDay(monthOf(now, calendar).first), lastDay: today };
    case 'lastMonth': {
      const last = recentMonths(now, calendar, 2)[1] ?? monthOf(now, calendar);
      return { firstDay: isoDay(last.first), lastDay: isoDay(last.last) };
    }
    case 'year':
      return { firstDay: isoDay(fiscalYearOf(now).first), lastDay: today };
  }
}

/** Rows by month only make sense over more than one month. */
export function defaultBy(preset: Preset): By {
  return preset === 'year' ? 'month' : 'day';
}

export function daysBetween({ firstDay, lastDay }: Days): number {
  return (Date.parse(lastDay) - Date.parse(firstDay)) / 86_400_000 + 1;
}

/** Why a chosen period cannot be shown, or null. */
export function periodProblem(days: Days, now: Date): 'order' | 'long' | 'future' | null {
  const count = daysBetween(days);
  if (count < 1) return 'order';
  if (count > MAX_DAYS) return 'long';
  if (days.lastDay > isoDay(nepalDateOf(now))) return 'future';
  return null;
}

/**
 * Keep the last figures on screen while the next period loads, but only rows of the same kind: days
 * relabelled as months would be wrong for a moment.
 */
export function keepSameRows(by: By, calendar: Calendar) {
  return <T>(previous: T | undefined, query?: { queryKey: readonly unknown[] }): T | undefined => {
    const params = query?.queryKey[1] as { by?: string; calendar?: string } | undefined;
    return params?.by === by && params.calendar === calendar ? previous : undefined;
  };
}
