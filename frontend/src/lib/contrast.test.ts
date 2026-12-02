import { contrastRatio, relativeLuminance } from './contrast';

describe('contrast', () => {
  it('matches the WCAG reference extremes', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 10);
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 10);
    expect(contrastRatio('#777777', '#777777')).toBe(1);
  });

  it('is symmetric', () => {
    expect(contrastRatio('#1A1F29', '#F3701E')).toBeCloseTo(
      contrastRatio('#F3701E', '#1A1F29'),
      10,
    );
  });

  it('reproduces the ratios quoted in the plan (§12.2) and ADR 0006', () => {
    expect(contrastRatio('#FFFFFF', '#F3701E')).toBeCloseTo(2.94, 2); // white on orange: fails
    expect(contrastRatio('#1A1F29', '#F3701E')).toBeCloseTo(5.62, 2); // dark ink on orange: passes
    expect(contrastRatio('#C2540A', '#FFFFFF')).toBeCloseTo(4.6, 1);
  });

  it('rejects anything that is not #RRGGBB', () => {
    expect(() => relativeLuminance('#FFF')).toThrow();
    expect(() => relativeLuminance('orange')).toThrow();
  });
});
