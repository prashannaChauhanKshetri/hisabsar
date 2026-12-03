// Money is an integer number of whole Nepali rupees: no paisa, no floats (ADR 0009).

import { toNepaliDigits } from './digits';

// en-IN gives lakh/crore grouping: 1,25,000 and 1,25,00,000.
const grouping = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export interface MoneyFormatOptions {
  /** Devanagari digits (`NPR १,२५,०००`). A device setting, independent of UI language. */
  nepaliDigits?: boolean;
}

/** Throws unless `npr` is a whole number of rupees that JavaScript can represent exactly. */
function assertNpr(npr: number): void {
  if (!Number.isSafeInteger(npr)) {
    throw new RangeError(`Money must be a whole number of rupees, got ${String(npr)}`);
  }
}

/** `125000` → `1,25,000`: the amount without "NPR", for columns headed "Amount (NPR)" and ranges. */
export function formatRupees(
  npr: number,
  { nepaliDigits = false }: MoneyFormatOptions = {},
): string {
  assertNpr(npr);
  const text = `${npr < 0 ? '-' : ''}${grouping.format(Math.abs(npr))}`;
  return nepaliDigits ? toNepaliDigits(text) : text;
}

/**
 * `125000` → `NPR 1,25,000`; `-500` → `-NPR 500` (returns and refunds).
 * Throws on fractions, NaN and unsafe integers: a non-integer here means a bug upstream.
 */
export function formatNpr(npr: number, { nepaliDigits = false }: MoneyFormatOptions = {}): string {
  assertNpr(npr);
  const digits = grouping.format(Math.abs(npr));
  const text = `${npr < 0 ? '-' : ''}NPR ${digits}`;
  return nepaliDigits ? toNepaliDigits(text) : text;
}
