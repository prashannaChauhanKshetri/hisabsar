import { useTranslation } from 'react-i18next';

import {
  type Calendar,
  dayIn,
  formatDate,
  formatMonth,
  monthNames,
  noonInNepal,
} from '@/lib/calendar';
import { toNepaliDigits } from '@/lib/digits';
import { usePreferences } from '@/lib/preferences';

import type { By } from '@/components/report/periods';

export interface Span {
  firstDay: string;
  lastDay: string;
}

/** How a row's days are named, as the device shows dates: `2083 Mangsir 15`, `2083 Mangsir`. */
export function useSpanLabels(by: By) {
  const { calendarDisplay, language, nepaliDigits } = usePreferences();
  const calendar: Calendar = calendarDisplay === 'ad' ? 'ad' : 'bs';
  const options = { language, nepaliDigits };
  const digits = (text: string) => (nepaliDigits ? toNepaliDigits(text) : text);
  const day = (iso: string) => formatDate(noonInNepal(iso), calendarDisplay, options);
  return {
    calendar,
    day,
    /** The row's name in full. */
    full: (span: Span) =>
      by === 'day'
        ? day(span.firstDay)
        : formatMonth(
            { first: dayIn(span.firstDay, 'ad'), last: dayIn(span.lastDay, 'ad') },
            calendar,
            options,
          ),
    /** Under a chart's column: the day of the month, or the month's name (Ashwin and Ashadh both
     * start "Ash", so never cut short). */
    axis: (span: Span) => {
      const date = dayIn(span.firstDay, calendar);
      return by === 'day'
        ? digits(String(date.day))
        : (monthNames(calendar, language)[date.month - 1] ?? '');
    },
  };
}

export function useBillCount() {
  const { t } = useTranslation();
  const { nepaliDigits } = usePreferences();
  return (count: number) => {
    const text = t('reports.billCount', { count });
    return nepaliDigits ? toNepaliDigits(text) : text;
  };
}
