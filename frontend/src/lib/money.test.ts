import { formatNpr } from './money';

describe('formatNpr', () => {
  it.each([
    [0, 'NPR 0'],
    [950, 'NPR 950'],
    [1250, 'NPR 1,250'],
    [125000, 'NPR 1,25,000'],
    [12500000, 'NPR 1,25,00,000'],
    [-500, '-NPR 500'],
  ])('%i → %s', (npr, expected) => {
    expect(formatNpr(npr)).toBe(expected);
  });

  it('uses Devanagari digits on request, keeping lakh grouping', () => {
    expect(formatNpr(125000, { nepaliDigits: true })).toBe('NPR १,२५,०००');
  });

  it.each([12.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'rejects %s (money is whole rupees)',
    (bad) => {
      expect(() => formatNpr(bad)).toThrow(RangeError);
    },
  );
});
