// WCAG 2.1 contrast maths (https://www.w3.org/TR/WCAG21/#dfn-contrast-ratio).
// Used by the theme tests so a palette change cannot silently break readability.

/** Minimum ratios from WCAG 2.1 AA. */
export const WCAG_AA = {
  /** Normal-size text (1.4.3). */
  text: 4.5,
  /** Icons, focus rings, borders that identify a control or its state (1.4.11). */
  ui: 3,
} as const;

function channel(hex2: string): number {
  const v = Number.parseInt(hex2, 16) / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance (0 = black, 1 = white) of a `#RRGGBB` colour. */
export function relativeLuminance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`Expected #RRGGBB, got "${hex}"`);
  const [, r = '', g = '', b = ''] = m;
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Contrast ratio between two `#RRGGBB` colours, from 1 (none) to 21 (black on white). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}
