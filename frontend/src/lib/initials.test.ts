import { describe, expect, it } from 'vitest';

import { shopInitials } from './initials';

describe('shopInitials', () => {
  it.each([
    ['Femina', 'F'],
    ['femina', 'F'],
    ['Femina Fashion House', 'FF'],
    ['  Femina  ', 'F'],
  ])('%s → %s', (name, initials) => {
    expect(shopInitials(name)).toBe(initials);
  });
});
