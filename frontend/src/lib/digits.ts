const DEVANAGARI = '०१२३४५६७८९';

/** Replaces ASCII digits 0–9 with Devanagari digits ०–९. Other characters are left alone. */
export function toNepaliDigits(text: string): string {
  return text.replace(/[0-9]/g, (d) => DEVANAGARI[Number(d)] ?? d);
}

/** Devanagari digits ०–९ back to 0–9, for what is typed on a Nepali keyboard. */
export function toLatinDigits(text: string): string {
  return text.replace(/[०-९]/g, (d) => String(DEVANAGARI.indexOf(d)));
}
