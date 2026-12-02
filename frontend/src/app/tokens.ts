// The one place where Hisabsar's colours are defined (plan §12.2, ADR 0006).
// Components never use these hex values directly: they use the `--hs-*` CSS variables generated
// from this file (see theme.ts) or Mantine colour names (`brand`, `slate`, …).
//
// 60-30-10 rule: ~60% warm neutrals (cream / ink), ~30% slate and steel, ~10% orange. Orange marks
// only the primary action, the active nav item, the focus ring and the hero KPI.

import type { MantineColorsTuple } from '@mantine/core';

/** Mantine 10-shade tuples, index 5 = base. Copied exactly from plan §12.2. */
export const palette = {
  brand: [
    '#FFF3EA',
    '#FFE1CC',
    '#FFC299',
    '#FFA166',
    '#F98A41',
    '#F3701E',
    '#D95F12',
    '#C2540A',
    '#9A420A',
    '#6E2F08',
  ],
  slate: [
    '#EEF1F6',
    '#D9DFEA',
    '#B4C0D3',
    '#8E9FBB',
    '#6C80A0',
    '#4B607F',
    '#3E5069',
    '#314054',
    '#243040',
    '#171F2B',
  ],
  steel: [
    '#EDF3F4',
    '#D3E0E3',
    '#A9C1C7',
    '#7FA1AA',
    '#5A7F89',
    '#3F5A62',
    '#344B52',
    '#2A3C42',
    '#1F2D31',
    '#141E21',
  ],
  cream: [
    '#FFFDF9',
    '#FBF7F2',
    '#F5EDE3',
    '#EFE3D6',
    '#E8D8C9',
    '#D9C4B0',
    '#BFA68E',
    '#9C836C',
    '#74604E',
    '#4A3D31',
  ],
  peach: [
    '#FFF2EC',
    '#FFE0D3',
    '#FFC3AA',
    '#FFA27F',
    '#FE8254',
    '#F0693A',
    '#D2552A',
    '#AE4421',
    '#86341A',
    '#5E2412',
  ],
} as const satisfies Record<string, MantineColorsTuple>;

/** Dark ink used for text on any orange or peach fill. White on orange is only 2.94:1. */
export const ON_PRIMARY = '#1A1F29';

/**
 * Semantic tokens. Keys become CSS variables: `bg` → `--hs-bg`, `text3` → `--hs-text-3`.
 *
 * Where a value differs from plan §12.2 it is because the plan's value failed WCAG AA when measured
 * (see ADR 0006). `*Text` tokens are the readable-as-text shade of a status colour; the plain
 * status colour is for fills, icons and borders.
 */
export const semanticTokens = {
  light: {
    bg: palette.cream[1],
    surface: '#FFFFFF',
    surface2: palette.cream[2],
    border: palette.cream[4],
    text: '#1E2633',
    text2: palette.slate[5],
    text3: '#5A6680', // plan: #64718A — 4.24:1 on surface-2, below 4.5
    primary: palette.brand[5],
    primaryHover: palette.brand[4], // plan: brand-6, but dark ink on brand-6 is 4.40:1; hover goes lighter
    primaryText: palette.brand[8], // plan allows brand-7 on white only; brand-8 passes on every surface
    onPrimary: ON_PRIMARY,
    focusRing: palette.brand[6], // brand-5 is 2.75:1 on cream, below the 3:1 UI minimum
    info: palette.slate[5],
    success: '#2F9E6B',
    successText: '#1F7A52',
    warning: '#C98A00',
    warningText: '#8A5D00',
    danger: '#D64545',
    dangerText: '#B83232',
    sidebarBg: palette.steel[5],
    sidebarText: palette.cream[1],
    sidebarText2: palette.steel[1],
    sidebarActiveBg: palette.steel[6], // darker, not lighter: keeps the orange marker above 3:1
    sidebarActiveAccent: palette.brand[4],
  },
  dark: {
    bg: '#12161D', // never pure black
    surface: '#1B212B',
    surface2: '#232B38',
    border: '#2F3A4A',
    text: palette.cream[3],
    text2: '#A9B4C4',
    text3: '#8592A6',
    primary: palette.brand[5], // same hue in both schemes
    primaryHover: palette.peach[4],
    primaryText: palette.brand[4],
    onPrimary: ON_PRIMARY,
    focusRing: palette.brand[5],
    info: palette.slate[3],
    success: '#46B883',
    successText: '#46B883',
    warning: '#E0A100',
    warningText: '#E0A100',
    danger: '#E56A6A',
    dangerText: '#EE7B7B', // plan's #E56A6A is 4.48:1 on surface-2
    sidebarBg: '#151A22',
    sidebarText: palette.cream[3],
    sidebarText2: '#A9B4C4',
    sidebarActiveBg: '#222A36',
    sidebarActiveAccent: palette.brand[4],
  },
} as const;

export type SemanticToken = keyof (typeof semanticTokens)['light'];

/** `text3` → `--hs-text-3` */
export function cssVarName(token: SemanticToken): `--hs-${string}` {
  return `--hs-${token.replace(/[A-Z0-9]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/** Use in style props: `c={hs('text3')}` → `var(--hs-text-3)` */
export function hs(token: SemanticToken): string {
  return `var(${cssVarName(token)})`;
}
