import { toLatinDigits } from '@/lib/digits';

/** The bill's own number after the counter and year: S2-R1-8283-000042 → "42". */
export function billSeq(billNo: string): string {
  return String(Number(billNo.split('-').at(-1) ?? ''));
}

/**
 * Cancelling a bill is confirmed by typing its number (plan §12.5 rule 5, Q31). The whole number
 * or its last part will do, in either kind of digits, with or without the leading zeros.
 */
export function typedBillNo(typed: string, billNo: string): boolean {
  const text = toLatinDigits(typed).trim().toUpperCase();
  if (!text) return false;
  if (text === billNo.toUpperCase()) return true;
  return /^\d+$/.test(text) && String(Number(text)) === billSeq(billNo);
}
