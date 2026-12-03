// Code 128 barcodes (owner's answer A4: Code 128, digits only), drawn by us so a label prints at
// exact millimetre sizes. Checked against JsBarcode in the unit tests.
//
// A symbol is: start code, data, checksum, stop code. Each code is 3 bars and 3 spaces, 11 modules
// wide in total; the stop code has a final 2-module bar (13 modules). Digits-only text of even
// length uses code set C (two digits per code), which keeps our 8-digit barcodes short. Anything
// else uses code set B (printable ASCII).

/** Bar and space widths, in modules, for each code value 0–106 (ten per line). */
// prettier-ignore
const PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
] as const;

const START_B = 104;
const START_C = 105;
const STOP = 106;

/** Quiet zone each side, in modules: scanners need a blank margin of at least 10. */
export const QUIET_ZONE = 10;

/** The code values of a symbol: start, data, checksum, stop. */
export function code128Values(text: string): number[] {
  if (text.length === 0) throw new Error('Nothing to encode');
  let values: number[];
  if (/^\d+$/.test(text) && text.length % 2 === 0) {
    values = [START_C];
    for (let i = 0; i < text.length; i += 2) values.push(Number(text.slice(i, i + 2)));
  } else {
    values = [START_B];
    for (const char of text) {
      const code = char.charCodeAt(0);
      if (code < 32 || code > 126) throw new Error(`Cannot encode ${JSON.stringify(char)}`);
      values.push(code - 32);
    }
  }
  // Checksum: start value plus each data value times its position, modulo 103.
  const checksum = values.reduce((sum, value, i) => sum + value * Math.max(i, 1), 0) % 103;
  return [...values, checksum, STOP];
}

/** Alternating bar and space widths in modules, starting and ending with a bar. */
export function code128Widths(text: string): number[] {
  return code128Values(text).flatMap((value) => {
    const pattern = PATTERNS[value];
    if (pattern === undefined) throw new Error(`No Code 128 pattern for ${String(value)}`);
    return Array.from(pattern, Number);
  });
}

/** Total width in modules, quiet zones included: what a label must have room for. */
export function code128Modules(text: string): number {
  return code128Widths(text).reduce((a, b) => a + b, 0) + 2 * QUIET_ZONE;
}

export const PATTERNS_FOR_TESTS = PATTERNS;
