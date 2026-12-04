import sharedFixtures from '../../../shared/bill-fixtures.json';

import type { BillMathsError } from './bill-maths';
import { computeBill, halfUp, shareOf, spread, type Discount, type LineInput } from './bill-maths';
import type { VatMode } from '@/api/model';

interface FixtureCase {
  name: string;
  vatMode: VatMode;
  vatRateBp: number;
  billDiscount: Discount | null;
  lines: LineInput[];
}

const fixtures = sharedFixtures as unknown as {
  cases: (FixtureCase & { expected: unknown })[];
  invalid: (FixtureCase & { error: string })[];
};

// The same cases the server passes (apps/sales/tests/test_pricing.py): the till and the server
// must agree to the rupee.
describe('computeBill on the shared fixtures', () => {
  it.each(fixtures.cases)('$name', ({ lines, billDiscount, vatMode, vatRateBp, expected }) => {
    expect(computeBill(lines, { billDiscount, vatMode, vatRateBp })).toEqual(expected);
  });

  it.each(fixtures.invalid)(
    'refuses: $name',
    ({ lines, billDiscount, vatMode, vatRateBp, error }) => {
      expect(() => computeBill(lines, { billDiscount, vatMode, vatRateBp })).toThrow(
        expect.objectContaining({ code: error }) as BillMathsError,
      );
    },
  );
});

describe('rounding helpers', () => {
  it('rounds half up, exactly, even for large amounts', () => {
    expect(halfUp(201, 2)).toBe(101);
    expect(halfUp(199, 2)).toBe(100);
    expect(halfUp(1_234_567_891 * 1300, 11_300)).toBe(142_029_934);
  });

  it('spreads a discount so the shares add up exactly, largest remainder first', () => {
    expect(spread(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(spread(10, [300, 700])).toEqual([3, 7]);
    expect(spread(0, [5, 5])).toEqual([0, 0]);
  });

  it('splits a line over returned pieces so they add up to what was paid', () => {
    expect([0, 1, 2].map((before) => shareOf(1000, 3, before, 1))).toEqual([333, 334, 333]);
    expect(shareOf(1000, 3, 0, 2)).toBe(667);
  });
});
