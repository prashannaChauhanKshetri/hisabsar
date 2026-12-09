import { useTranslation } from 'react-i18next';

import { formatDate, noonInNepal } from '@/lib/calendar';
import { usePreferences } from '@/lib/preferences';

import { type Days, type Preset, periodProblem, presetDays } from './periods';

/** The period as the address keeps it, so a report can be bookmarked or shared. */
export interface PeriodSearch {
  period?: Preset | undefined;
  /** Only for `period: 'custom'`: AD days, as the API takes them. */
  from?: string | undefined;
  to?: string | undefined;
}

export interface Period {
  preset: Preset;
  days: Days;
  /** The chosen days can be asked for (a custom period may not). */
  valid: boolean;
  /** Why not, in words. */
  problem: string | null;
  /** `2083 Mangsir 1 to 2083 Mangsir 23`, or one day. */
  periodText: string;
  /** Today, in the device's calendar. */
  todayText: string;
}

/** The days of the chosen period (this month when none), in the device's calendar. */
export function usePeriod(search: PeriodSearch, fallback: Preset = 'month'): Period {
  const { t } = useTranslation();
  const { calendarDisplay, language, nepaliDigits } = usePreferences();
  const calendar = calendarDisplay === 'ad' ? 'ad' : 'bs';
  const now = new Date();
  const preset = search.period ?? fallback;
  const today = presetDays('today', now, calendar);
  const days =
    preset === 'custom'
      ? { firstDay: search.from ?? today.firstDay, lastDay: search.to ?? today.lastDay }
      : presetDays(preset, now, calendar);
  const problem = periodProblem(days, now);
  const day = (iso: string) =>
    formatDate(noonInNepal(iso), calendarDisplay, { language, nepaliDigits });
  return {
    preset,
    days,
    valid: problem === null,
    problem: problem && t(`reports.period_${problem}`),
    periodText:
      days.firstDay === days.lastDay
        ? day(days.firstDay)
        : t('reports.periodText', { first: day(days.firstDay), last: day(days.lastDay) }),
    todayText: day(today.firstDay),
  };
}
