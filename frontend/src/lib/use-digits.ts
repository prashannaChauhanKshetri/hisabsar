import { toNepaliDigits } from './digits';
import { usePreferences } from './preferences';

/** A count (pieces, bills) or other number, in Nepali digits when the device shows them. */
export function useDigits(): (value: number | string) => string {
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  return (value) => (nepaliDigits ? toNepaliDigits(String(value)) : String(value));
}
