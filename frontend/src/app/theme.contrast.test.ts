// Guards WCAG 2.1 AA for every token pair the UI actually uses (ADR 0006).
// If you change a colour in tokens.ts and this fails, pick a shade that passes — do not lower the bar.

import { contrastRatio, WCAG_AA } from '@/lib/contrast';

import { semanticTokens, type SemanticToken } from './tokens';

type Pair = [fg: SemanticToken, bg: SemanticToken, min: number];

const SURFACES: SemanticToken[] = ['bg', 'surface', 'surface2'];
const TEXT_ON_SURFACES: SemanticToken[] = [
  'text',
  'text2',
  'text3',
  'primaryText',
  'info',
  'successText',
  'warningText',
  'dangerText',
];

const pairs: Pair[] = [
  ...TEXT_ON_SURFACES.flatMap((fg) => SURFACES.map((bg): Pair => [fg, bg, WCAG_AA.text])),
  // Text on orange fills (Pay button), at rest and on hover.
  ['onPrimary', 'primary', WCAG_AA.text],
  ['onPrimary', 'primaryHover', WCAG_AA.text],
  // Focus ring must stand out from every surface it can sit on.
  ...SURFACES.map((bg): Pair => ['focusRing', bg, WCAG_AA.ui]),
  // Input and control outlines must be visible against the page and inputs (WCAG 1.4.11).
  ...(['bg', 'surface'] as const).map((bg): Pair => ['controlBorder', bg, WCAG_AA.ui]),
  // Sidebar: labels on the teal, on the raised profile card, and the gold active pill.
  ['sidebarText', 'sidebarBg', WCAG_AA.text],
  ['sidebarText2', 'sidebarBg', WCAG_AA.text],
  ['sidebarText', 'sidebarRaised', WCAG_AA.text],
  ['sidebarText2', 'sidebarRaised', WCAG_AA.text],
  ['sidebarActiveText', 'sidebarActiveBg', WCAG_AA.text],
  ['sidebarActiveBg', 'sidebarBg', WCAG_AA.ui],
];

describe.each(['light', 'dark'] as const)('%s scheme contrast', (scheme) => {
  const t = semanticTokens[scheme];
  it.each(pairs)('%s on %s ≥ %s:1', (fg, bg, min) => {
    expect(contrastRatio(t[fg], t[bg])).toBeGreaterThanOrEqual(min);
  });
});
