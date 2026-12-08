import { toNepaliDigits } from '@/lib/digits';
import { formatRupees } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

export type FigureKind = 'money' | 'count' | 'percent';

/** A figure in a report: `1,25,000` for money (the heading says NPR), `12`, `38%`. */
export function useFigure() {
  const { nepaliDigits } = usePreferences();
  const digits = (text: string) => (nepaliDigits ? toNepaliDigits(text) : text);
  return (kind: FigureKind, value: number) =>
    kind === 'money'
      ? formatRupees(value, { nepaliDigits })
      : digits(kind === 'percent' ? `${String(value)}%` : String(value));
}
