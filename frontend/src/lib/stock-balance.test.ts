import { describe, expect, it } from 'vitest';

import { balancesAfter } from './stock-balance';

describe('balancesAfter', () => {
  it('walks back from what is on hand now', () => {
    // Newest first: a sale of 2, a return of 1, opening stock of 5 → 5 + 1 - 2 = 4 now.
    expect(balancesAfter([-2, 1, 5], 4)).toEqual([4, 6, 5]);
  });

  it('shows stock below zero as it was', () => {
    expect(balancesAfter([-1, -1, 1], -1)).toEqual([-1, 0, 1]);
  });

  it('has nothing to show for no movements', () => {
    expect(balancesAfter([], 3)).toEqual([]);
  });
});
