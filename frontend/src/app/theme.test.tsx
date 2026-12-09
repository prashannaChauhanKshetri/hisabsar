import { render, screen } from '@testing-library/react';
import { Button } from '@mantine/core';

import postcssConfig from '../../postcss.config.cjs?raw';

import { contrastRatio, relativeLuminance } from '@/lib/contrast';

import { Providers } from './providers';
import { cssVariablesResolver, theme } from './theme';
import { cssVarName, palette, semanticTokens } from './tokens';

describe('palette', () => {
  // Deliberately repeats the values: any edit to tokens.ts must be a conscious change here too.
  it('keeps the colours sampled from the reference designs (ADR 0010)', () => {
    expect(palette.brand[5]).toBe('#B29041'); // gold: buttons, active item
    expect(palette.teal[7]).toBe('#1D3C3D'); // sidebar
    expect(palette.sage[2]).toBe('#DBE2DE'); // cards and panels
    expect(palette.cream[1]).toBe('#F6F5F2'); // page
    expect(palette.maroon[6]).toBe('#723431'); // second chart colour
  });

  it('has light-to-dark shades, lightest first', () => {
    for (const tuple of Object.values(palette)) {
      const luminances = tuple.map((hex) => relativeLuminance(hex));
      expect(luminances).toEqual([...luminances].sort((x, y) => y - x));
    }
  });

  it('has 10 shades per colour', () => {
    for (const tuple of Object.values(palette)) expect(tuple).toHaveLength(10);
  });
});

describe('semantic tokens', () => {
  it('defines the same tokens in light and dark', () => {
    expect(Object.keys(semanticTokens.dark).sort()).toEqual(
      Object.keys(semanticTokens.light).sort(),
    );
  });

  it('names CSS variables the way the plan does', () => {
    expect(cssVarName('surface2')).toBe('--hs-surface-2');
    expect(cssVarName('text3')).toBe('--hs-text-3');
    expect(cssVarName('onPrimary')).toBe('--hs-on-primary');
  });

  it('emits every token as a CSS variable in both schemes', () => {
    const vars = cssVariablesResolver(theme as never);
    expect(vars.light['--hs-on-primary']).toBe('#1A1F29');
    expect(vars.dark['--hs-bg']).toBe('#0F1A1A');
    // Mantine links use the readable orange, not brand-5 (2.94:1 on white).
    expect(vars.light['--mantine-color-anchor']).toBe(semanticTokens.light.primaryText);
    expect(vars.dark['--mantine-color-anchor']).toBe(semanticTokens.dark.primaryText);
    expect(Object.keys(vars.light).filter((k) => k.startsWith('--hs-'))).toHaveLength(
      Object.keys(semanticTokens.light).length,
    );
  });

  it('keeps ink readable on a hovered primary button and field errors readable (AA)', () => {
    const vars = cssVariablesResolver(theme as never);
    for (const scheme of ['light', 'dark'] as const) {
      const hover = vars[scheme]['--mantine-primary-color-filled-hover'] ?? '';
      expect(contrastRatio(semanticTokens[scheme].onPrimary, hover)).toBeGreaterThanOrEqual(4.5);
      const error = vars[scheme]['--mantine-color-error'] ?? '';
      expect(contrastRatio(error, semanticTokens[scheme].surface)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('breakpoints', () => {
  it('are identical in theme.ts and postcss.config.cjs', () => {
    for (const [name, value] of Object.entries(theme.breakpoints ?? {})) {
      expect(postcssConfig).toContain(`'mantine-breakpoint-${name}': '${value}'`);
    }
  });
});

describe('text colour on filled colours (ADR 0006)', () => {
  function cssVarsOf(color: string) {
    render(
      <Providers env="test">
        <Button color={color}>Pay</Button>
      </Providers>,
    );
    const { style } = screen.getByRole('button', { name: 'Pay' });
    return {
      text: style.getPropertyValue('--button-color'),
      hover: style.getPropertyValue('--button-hover'),
    };
  }

  it('Pay button (brand) uses dark ink and the lighter hover token', () => {
    expect(cssVarsOf('brand')).toEqual({
      text: 'var(--hs-on-primary)',
      hover: 'var(--hs-primary-hover)',
    });
  });

  it.each([
    ['brand.6', 'var(--mantine-color-brand-5)'],
    ['maroon.2', 'var(--mantine-color-maroon-1)'],
  ])('%s uses dark ink and hovers one shade lighter', (color, hover) => {
    expect(cssVarsOf(color)).toEqual({ text: 'var(--hs-on-primary)', hover });
  });

  it.each(['brand.9', 'teal', 'maroon'])(
    '%s keeps white text (higher contrast than ink)',
    (color) => {
      expect(cssVarsOf(color).text).toBe('var(--mantine-color-white)');
    },
  );
});
