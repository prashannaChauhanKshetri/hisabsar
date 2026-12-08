import { toNepaliDigits } from '@/lib/digits';
import { formatRupees } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

/** A figure in a report: `1,25,000` for money (the heading says NPR), `12` for a count. */
export function useFigure() {
  const { nepaliDigits } = usePreferences();
  return (kind: 'money' | 'count', value: number) =>
    kind === 'money'
      ? formatRupees(value, { nepaliDigits })
      : nepaliDigits
        ? toNepaliDigits(String(value))
        : String(value);
}
