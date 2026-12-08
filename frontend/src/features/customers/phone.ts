// The server's phone rule (apps/parties/services.normalise_phone), so the form can say so at once.

const SEPARATORS = /[\s\-.()]/g;

/** Digits only, without Nepal's +977: "+977 985-8021234" → "9858021234". Null when it is not a
 * phone number: a mobile has ten digits, a landline with its area code seven to nine. */
export function phoneDigits(raw: string): string | null {
  let digits = raw.trim().replace(SEPARATORS, '');
  if (digits.startsWith('+977')) digits = digits.slice(4);
  else if (digits.startsWith('00977')) digits = digits.slice(5);
  return /^\d{7,10}$/.test(digits) ? digits : null;
}

/** 9858021234 → "985-8021234", as people say it; anything else as it is. */
export function formatPhone(digits: string): string {
  return digits.length === 10 ? `${digits.slice(0, 3)}-${digits.slice(3)}` : digits;
}
