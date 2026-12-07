import { describe, expect, it } from 'vitest';

import { countedNpr, differenceOf, NO_NOTES } from './count';

describe('counting the drawer', () => {
  it('adds the notes and the coins; an empty field is none', () => {
    expect(countedNpr(NO_NOTES, null)).toBe(0);
    expect(countedNpr({ ...NO_NOTES, 1000: 4, 100: 4, 50: 1, 5: 3 }, 12)).toBe(4477);
  });

  it('says how far the count is from what was expected', () => {
    expect(differenceOf(4450, 4450)).toEqual({ kind: 'match' });
    expect(differenceOf(4445, 4450)).toEqual({ kind: 'short', amountNpr: 5 });
    expect(differenceOf(4500, 4450)).toEqual({ kind: 'over', amountNpr: 50 });
  });
});
