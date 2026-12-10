// Mantine theme for Hisabsar. Values come from plan §12.2–12.4 and §12.9; colours from tokens.ts.

import {
  createTheme,
  defaultVariantColorsResolver,
  parseThemeColor,
  rem,
  type CSSVariablesResolver,
  type VariantColorsResolver,
} from '@mantine/core';

import { contrastRatio } from '@/lib/contrast';

import { cssVarName, ON_PRIMARY, palette, semanticTokens, type SemanticToken } from './tokens';

// Register the plan's sixth breakpoint (`xxl`) with Mantine's types.
declare module '@mantine/core' {
  export interface MantineThemeSizesOverride {
    breakpoints: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl', string>;
  }
}

/** Shade Mantine uses for a filled colour given without one (`color="brand"`). Matches primaryShade. */
const BASE_SHADE = 5;

/**
 * Text colour for filled buttons, badges etc. (ADR 0006).
 *
 * Mantine's default is white text, or with `autoContrast` a luminance threshold (0.3). For our
 * orange that threshold is a coin toss: brand-5 has luminance 0.307. Instead we pick whichever of
 * dark ink or white has the higher WCAG contrast on the actual fill shade. When ink wins, hover goes
 * one shade *lighter* (darker would lower ink contrast: ink on brand-6 is 4.40:1).
 */
const variantColorResolver: VariantColorsResolver = (input) => {
  const resolved = defaultVariantColorsResolver(input);
  if (input.variant !== 'filled') return resolved;

  const parsed = parseThemeColor({
    color: input.color ?? input.theme.primaryColor,
    theme: input.theme,
  });
  if (!parsed.isThemeColor) return resolved;

  const shade = parsed.shade ?? BASE_SHADE;
  const fill = input.theme.colors[parsed.color]?.[shade];
  if (!fill || contrastRatio(ON_PRIMARY, fill) <= contrastRatio('#FFFFFF', fill)) return resolved;

  const isPrimaryDefault = parsed.color === input.theme.primaryColor && parsed.shade === undefined;
  return {
    ...resolved,
    color: 'var(--hs-on-primary)',
    hover: isPrimaryDefault
      ? 'var(--hs-primary-hover)'
      : `var(--mantine-color-${parsed.color}-${Math.max(shade - 1, 0)})`,
  };
};

const FONT_UI = "'Inter Variable', Inter, Mukta, system-ui, -apple-system, 'Segoe UI', sans-serif";

export const theme = createTheme({
  colors: palette,
  primaryColor: 'brand',
  primaryShade: { light: 5, dark: 5 },
  variantColorResolver,
  black: '#1E2633',
  white: '#FFFFFF',

  fontFamily: FONT_UI,
  fontFamilyMonospace: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
  // Plan §12.3 type scale (size / line-height): 12/16 caption · 14/20 tables · 16/24 body · 18/26 · 20/28
  fontSizes: { xs: rem(12), sm: rem(14), md: rem(16), lg: rem(18), xl: rem(20) },
  lineHeights: { xs: '1.3333', sm: '1.4286', md: '1.5', lg: '1.4444', xl: '1.4' },
  fontWeights: { regular: '400', medium: '500', bold: '700' },
  headings: {
    fontFamily: FONT_UI,
    fontWeight: '600',
    textWrap: 'pretty',
    sizes: {
      h1: { fontSize: rem(40), lineHeight: '1.2' }, // 40/48 — KPI size, rare as a heading
      h2: { fontSize: rem(32), lineHeight: '1.25' }, // 32/40
      h3: { fontSize: rem(24), lineHeight: '1.3333' }, // 24/32
      h4: { fontSize: rem(20), lineHeight: '1.4' }, // 20/28
      h5: { fontSize: rem(18), lineHeight: '1.4444' }, // 18/26
      h6: { fontSize: rem(16), lineHeight: '1.5' }, // 16/24
    },
  },

  // Plan §12.4: 4 px base unit on an 8-point grid.
  spacing: { xs: rem(4), sm: rem(8), md: rem(16), lg: rem(24), xl: rem(32) },
  // Inputs and buttons 10, cards 16, large panels and sheets 24, chips full (Mantine `xl` on Chip).
  radius: { xs: rem(4), sm: rem(6), md: rem(10), lg: rem(16), xl: rem(24) },
  defaultRadius: 'md',
  // Soft shadows, only for floating layers (menus, modals, drawers).
  shadows: {
    xs: '0 1px 2px rgb(26 31 41 / 0.06)',
    sm: '0 2px 6px rgb(26 31 41 / 0.08)',
    md: '0 6px 16px rgb(26 31 41 / 0.10)',
    lg: '0 12px 28px rgb(26 31 41 / 0.12)',
    xl: '0 20px 40px rgb(26 31 41 / 0.14)',
  },

  // Plan §12.9 bands as min-widths. Keep in sync with postcss.config.cjs (theme.test.ts checks).
  breakpoints: { xs: '0em', sm: '36em', md: '48em', lg: '64em', xl: '80em', xxl: '100em' },

  focusRing: 'auto',
  cursorType: 'pointer',
  respectReducedMotion: true,

  components: {
    // Icon buttons are exactly as tall as the input next to them (36 px).
    // Never pass `size` to an ActionIcon in app code: it would override touch mode's 50 px.
    ActionIcon: { defaultProps: { size: 'input-sm' } },
    // Help text goes under the box, so boxes side by side line up whether or not they have help.
    InputWrapper: {
      defaultProps: { inputWrapperOrder: ['label', 'input', 'error', 'description'] },
    },
    // Reference card layout: sage fill on the cream page, rounded, no border, roomy padding.
    Card: {
      defaultProps: { radius: 'lg', padding: 'lg' },
      styles: { root: { background: 'var(--hs-surface-2)' } },
    },
    Paper: { defaultProps: { radius: 'lg' } },
    // The top bar wears the sidebar's teal (owner's request, 2026-12-10): global.css `.hs-topbar`.
    AppShell: { classNames: { header: 'hs-topbar' } },
    // Sage track with a white thumb, like the reference's soft panels (Mantine default is grey).
    SegmentedControl: { styles: { root: { background: 'var(--hs-surface-2)' } } },
    Modal: { defaultProps: { radius: 'xl' } },
    Drawer: { defaultProps: { radius: 'xl' } },
    Chip: { defaultProps: { radius: 'xl' } },
  },
});

/** Emits every semantic token as a CSS variable, with separate light and dark values. */
export const cssVariablesResolver: CSSVariablesResolver = () => {
  const shared = (scheme: 'light' | 'dark') => ({
    // A plain primary button (no `color`) takes its hover from these, not from the variant
    // resolver: Mantine's default goes a shade darker, where ink is 4.47:1 (ADR 0006).
    '--mantine-primary-color-filled-hover': semanticTokens[scheme].primaryHover,
    '--mantine-color-brand-filled-hover': semanticTokens[scheme].primaryHover,
    // Field errors: Mantine's stock red is 3.3:1 on white.
    '--mantine-color-error': semanticTokens[scheme].dangerText,
  });
  const toVars = (scheme: 'light' | 'dark') =>
    Object.fromEntries(
      (Object.keys(semanticTokens[scheme]) as SemanticToken[]).map((k) => [
        cssVarName(k),
        semanticTokens[scheme][k],
      ]),
    );
  return {
    variables: {},
    light: {
      ...toVars('light'),
      // Map Mantine's own surface and text variables onto ours, so stock components match.
      '--mantine-color-body': semanticTokens.light.bg,
      '--mantine-color-text': semanticTokens.light.text,
      '--mantine-color-dimmed': semanticTokens.light.text3,
      // Mantine draws input and default-button outlines with this: needs 3:1 (WCAG 1.4.11).
      '--mantine-color-default-border': semanticTokens.light.controlBorder,
      // Links: Mantine defaults to brand-5, which is 2.94:1 on white (ADR 0006).
      '--mantine-color-anchor': semanticTokens.light.primaryText,
      ...shared('light'),
    },
    dark: {
      ...toVars('dark'),
      '--mantine-color-body': semanticTokens.dark.bg,
      '--mantine-color-text': semanticTokens.dark.text,
      '--mantine-color-dimmed': semanticTokens.dark.text3,
      '--mantine-color-default': semanticTokens.dark.surface,
      '--mantine-color-default-border': semanticTokens.dark.controlBorder,
      '--mantine-color-anchor': semanticTokens.dark.primaryText,
      ...shared('dark'),
    },
  };
};
