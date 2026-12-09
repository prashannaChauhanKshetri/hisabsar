import { toNepaliDigits } from '@/lib/digits';
import { formatRupees } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

export type FigureKind = 'money' | 'count' | 'percent';

/** A figure in a report: `1,25,000` for money (the heading says NPR), `12`, `38%`; a dash when
 * there is none yet (an open day has no count). */
export function useFigure() {
  const { nepaliDigits } = usePreferences();
  const digits = (text: string) => (nepaliDigits ? toNepaliDigits(text) : text);
  return (kind: FigureKind, value: number | null) =>
    value === null
      ? '—'
      : kind === 'money'
        ? formatRupees(value, { nepaliDigits })
        : digits(kind === 'percent' ? `${String(value)}%` : String(value));
}

/** Shown in red: below zero. */
export function isNegative(value: number | null): true | undefined {
  return value !== null && value < 0 ? true : undefined;
}
