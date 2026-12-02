import { render, screen } from '@testing-library/react';
import { Button } from '@mantine/core';

import postcssConfig from '../../postcss.config.cjs?raw';

import { Providers } from './providers';
import { cssVariablesResolver, theme } from './theme';
import { cssVarName, palette, semanticTokens } from './tokens';

describe('palette', () => {
  // Deliberately repeats the plan's values: any edit to tokens.ts must be a conscious change here too.
  it('matches plan §12.2 exactly', () => {
    expect(palette.brand).toEqual([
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
    ]);
    expect(palette.slate).toEqual([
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
    ]);
    expect(palette.steel).toEqual([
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
    ]);
    expect(palette.cream).toEqual([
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
    ]);
    expect(palette.peach).toEqual([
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
    ]);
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
    expect(vars.dark['--hs-bg']).toBe('#12161D');
    // Mantine links use the readable orange, not brand-5 (2.94:1 on white).
    expect(vars.light['--mantine-color-anchor']).toBe(semanticTokens.light.primaryText);
    expect(vars.dark['--mantine-color-anchor']).toBe(semanticTokens.dark.primaryText);
    expect(Object.keys(vars.light).filter((k) => k.startsWith('--hs-'))).toHaveLength(
      Object.keys(semanticTokens.light).length,
    );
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
    ['peach', 'var(--mantine-color-peach-4)'],
  ])('%s uses dark ink and hovers one shade lighter', (color, hover) => {
    expect(cssVarsOf(color)).toEqual({ text: 'var(--hs-on-primary)', hover });
  });

  it.each(['brand.9', 'slate', 'steel'])(
    '%s keeps white text (higher contrast than ink)',
    (color) => {
      expect(cssVarsOf(color).text).toBe('var(--mantine-color-white)');
    },
  );
});
