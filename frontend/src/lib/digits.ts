const DEVANAGARI = '०१२३४५६७८९';

/** Replaces ASCII digits 0–9 with Devanagari digits ०–९. Other characters are left alone. */
export function toNepaliDigits(text: string): string {
  return text.replace(/[0-9]/g, (d) => DEVANAGARI[Number(d)] ?? d);
}
