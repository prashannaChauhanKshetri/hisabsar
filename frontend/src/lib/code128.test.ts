import JsBarcode from 'jsbarcode';

import {
  code128Modules,
  code128Values,
  code128Widths,
  PATTERNS_FOR_TESTS,
  QUIET_ZONE,
} from './code128';

/** Bars as [start, width] in modules, as drawn by JsBarcode (an independent implementation). */
function referenceBars(text: string, format: 'CODE128B' | 'CODE128C'): [number, number][] {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  JsBarcode(svg, text, { format, width: 1, margin: 0, displayValue: false });
  // The bars are the rectangles inside the group; the one outside is the white background.
  return [...svg.querySelectorAll('g rect')].map((r): [number, number] => [
    Number(r.getAttribute('x')),
    Number(r.getAttribute('width')),
  ]);
}

/** Our bars as [start, width] in modules. */
function ourBars(text: string): [number, number][] {
  const bars: [number, number][] = [];
  let x = 0;
  code128Widths(text).forEach((w, i) => {
    if (i % 2 === 0) bars.push([x, w]);
    x += w;
  });
  return bars;
}

/** Modules in one pattern: its digits added up (ASCII digits only, so Array.from is safe). */
const sum = (pattern: string) => Array.from(pattern, Number).reduce((a, b) => a + b, 0);

describe('Code 128', () => {
  it('has 106 codes of 11 modules and a 13-module stop, all different', () => {
    expect(PATTERNS_FOR_TESTS).toHaveLength(107);
    PATTERNS_FOR_TESTS.slice(0, 106).forEach((p) => {
      expect(sum(p)).toBe(11);
    });
    expect(sum(PATTERNS_FOR_TESTS[106])).toBe(13);
    expect(new Set(PATTERNS_FOR_TESTS).size).toBe(107);
  });

  it('puts our 8-digit barcodes in code set C, two digits per code', () => {
    // Start C, 20 00 00 01, checksum (105 + 20·1 + 0·2 + 0·3 + 1·4) mod 103 = 26, stop.
    expect(code128Values('20000001')).toEqual([105, 20, 0, 0, 1, 26, 106]);
  });

  it.each(['20000001', '20000097', '29999999', '00000000'])(
    'draws %s exactly as JsBarcode does',
    (barcode) => {
      expect(ourBars(barcode)).toEqual(referenceBars(barcode, 'CODE128C'));
    },
  );

  it.each(['A-12', 'Kurta 7'])('draws text %s in code set B, as JsBarcode does', (text) => {
    expect(ourBars(text)).toEqual(referenceBars(text, 'CODE128B'));
  });

  it('an 8-digit barcode needs 79 modules plus the quiet zones', () => {
    // 7 codes: 6 × 11 + stop 13 = 79.
    expect(code128Modules('20000001')).toBe(79 + 2 * QUIET_ZONE);
  });

  it('refuses what Code 128 B cannot carry', () => {
    expect(() => code128Values('')).toThrow();
    expect(() => code128Values('रु')).toThrow();
  });
});
