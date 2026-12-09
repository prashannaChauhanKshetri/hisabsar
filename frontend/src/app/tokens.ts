// The one place where Hisabsar's colours are defined (ADR 0010, sampled from the owner's reference
// designs in docs/design/). Components never use these hex values directly: they use the `--hs-*`
// CSS variables generated from this file (see theme.ts) or Mantine colour names (`brand`, `teal`, …).
//
// 60-30-10: ~60% warm neutrals (cream page, sage cards), ~30% deep teal, ~10% gold. Gold marks the
// primary action, the active nav item, selected tiles, toggles that are on, and the hero KPI.

import type { MantineColorsTuple } from '@mantine/core';

/** Mantine 10-shade tuples. Anchors sampled from the references are marked. */
export const palette = {
  // Gold. Anchor brand-5 #B29041 (buttons, active item). Lighter: mixed toward white, darker: toward
  // near-black, in linear light.
  brand: [
    '#FAF8F6',
    '#EEE8E1',
    '#E1D7C8',
    '#D3C3AA',
    '#C3AC83',
    '#B29041',
    '#A0813A',
    '#8B7031',
    '#715B26',
    '#4C3C17',
  ],
  // Deep teal. Anchor teal-7 #1D3C3D (sidebar). Light shades keep a green tint for chips and hovers.
  teal: [
    '#EEF5F3',
    '#D6E6E3',
    '#B8D2CD',
    '#95BAB3',
    '#6F9E96',
    '#4D8079',
    '#2F5E5C',
    '#1D3C3D',
    '#142D2E',
    '#0A1C1D',
  ],
  // Sage. Anchor sage-2 #DBE2DE (cards, panels, checkout panel).
  sage: [
    '#FCFDFD',
    '#ECF0EE',
    '#DBE2DE',
    '#CFD6D2',
    '#C2C8C4',
    '#B3B9B6',
    '#A3A9A6',
    '#909693',
    '#7A7F7D',
    '#5D625F',
  ],
  // Cream. Anchor cream-1 #F6F5F2 (page background).
  cream: [
    '#FEFEFE',
    '#F6F5F2',
    '#EAE9E6',
    '#DEDDDA',
    '#D0CFCC',
    '#C1C0BE',
    '#B1B0AD',
    '#9E9D9A',
    '#878684',
    '#6B6A67',
  ],
  // Maroon. Anchor maroon-6 #723431 (second chart colour).
  maroon: [
    '#F7F6F6',
    '#E8E4E4',
    '#D7CFCF',
    '#C4B8B8',
    '#AE9C9B',
    '#947675',
    '#723431',
    '#622C29',
    '#4E211F',
    '#311210',
  ],
  // Mantine's own dark scale, which its components use in dark mode: inputs (dark-6), hovers and
  // the selected segment (dark-5), borders (dark-4), placeholders (dark-3). Mantine's default is a
  // neutral grey that clashes with the teal-tinted dark tokens below, so it is replaced by the same
  // values (3D). Text 0–2, control border 3, surface 6, page 7, sidebar 8. dark-5 (hovers, the
  // selected segment) is a step above the cards' surface-2, as Mantine's grey was, so it shows.
  dark: [
    '#ECEAE4',
    '#B5C6C2',
    '#93A6A2',
    '#5E7A75',
    '#4A6461',
    '#3A5250',
    '#162424',
    '#0F1A1A',
    '#0B1515',
    '#070F0F',
  ],
} as const satisfies Record<string, MantineColorsTuple>;

/** Dark ink used for text on gold fills. White on gold is only 3.02:1; this is 5.47:1. */
export const ON_PRIMARY = '#1A1F29';

/**
 * Semantic tokens. Keys become CSS variables: `bg` → `--hs-bg`, `text3` → `--hs-text-3`.
 *
 * Every text/background pair is checked in theme.contrast.test.ts (WCAG 2.1 AA). Gold is too light
 * to read as text (2.77:1 on cream), so text and links use `primaryText` (brand-8), and the focus ring
 * uses brand-7. `*Text` tokens are the readable-as-text shade of a status colour; the plain status
 * colour is for fills, icons and borders.
 */
export const semanticTokens = {
  light: {
    bg: palette.cream[1], // page
    surface: '#FFFFFF', // inputs, menus, modals
    surface2: palette.sage[2], // cards, panels, cart, table header
    border: palette.sage[3], // dividers (decorative)
    controlBorder: palette.sage[8], // input and control outlines: 3:1 against the page (WCAG 1.4.11)
    text: '#172526',
    text2: '#3F5553',
    text3: '#566664',
    primary: palette.brand[5],
    primaryHover: palette.brand[4], // ink text, so hover goes lighter (darker would lose contrast)
    primarySoft: palette.brand[3], // "off" toggles, soft accents (reference #D1BE8D)
    primaryText: palette.brand[8],
    onPrimary: ON_PRIMARY,
    focusRing: palette.brand[7],
    info: palette.teal[6],
    success: '#2F7D5B',
    successText: '#23674A',
    warning: '#C2410C', // burnt orange: must not look like the gold primary
    warningText: '#9A3412',
    danger: '#C0392B',
    dangerText: '#A12A1E',
    sidebarBg: palette.teal[7],
    sidebarRaised: '#224546', // profile card on the sidebar (sampled)
    sidebarText: palette.cream[1],
    sidebarText2: '#A9BDB8',
    sidebarActiveBg: palette.brand[5], // gold pill
    sidebarActiveText: ON_PRIMARY,
  },
  dark: {
    bg: '#0F1A1A', // teal-tinted, never pure black
    surface: '#162424',
    surface2: '#1E3030',
    border: '#2B4040',
    controlBorder: '#5E7A75',
    text: '#ECEAE4',
    text2: '#B5C6C2',
    text3: '#93A6A2',
    primary: palette.brand[5],
    primaryHover: palette.brand[4],
    primarySoft: '#5C4D2A',
    primaryText: palette.brand[3],
    onPrimary: ON_PRIMARY,
    focusRing: palette.brand[4],
    info: palette.teal[3],
    success: '#4CB083',
    successText: '#5BC08F',
    warning: '#F08A4B',
    warningText: '#F59E66',
    danger: '#F07167',
    dangerText: '#F58A80',
    sidebarBg: '#0B1515',
    sidebarRaised: '#142222',
    sidebarText: palette.cream[2],
    sidebarText2: '#A9BDB8',
    sidebarActiveBg: palette.brand[5],
    sidebarActiveText: ON_PRIMARY,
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
