// Telling a barcode scanner from a person typing. A USB scanner is a keyboard that types a whole
// code in a few milliseconds and presses Enter; a person takes a tenth of a second or more per key.

/** Slower than this per key is a person typing. Scanners are well under 10 ms. */
export const SCANNER_MS_PER_KEY = 35;

/** How the code arrived. */
export type ScanSource = 'scanner' | 'typed' | 'camera';

/**
 * From the times of the keys that made the code (milliseconds, first to last, Enter not included).
 * A short code is a person: scanners only show themselves over several keys.
 */
export function sourceOf(keyTimes: readonly number[]): Exclude<ScanSource, 'camera'> {
  const first = keyTimes[0];
  const last = keyTimes.at(-1);
  if (keyTimes.length < 4 || first === undefined || last === undefined) return 'typed';
  return (last - first) / (keyTimes.length - 1) < SCANNER_MS_PER_KEY ? 'scanner' : 'typed';
}
