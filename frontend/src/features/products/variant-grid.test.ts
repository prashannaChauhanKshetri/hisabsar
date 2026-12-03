import type { Option, Variant } from '@/api/model';

import {
  cellKey,
  cellsMissingPrice,
  fillPrice,
  gridPairs,
  inShopOrder,
  newPairs,
  sortVariants,
  toVariants,
} from './variant-grid';

const sizes: Option[] = ['S', 'M', 'L'].map((value, i) => ({
  id: value,
  kind: 'size',
  value,
  sortOrder: i,
}));
const colours: Option[] = ['Black', 'Maroon'].map((value, i) => ({
  id: value,
  kind: 'colour',
  value,
  sortOrder: i,
}));

function variant(size: string, colour: string): Variant {
  return {
    id: `${size}-${colour}`,
    size,
    colour,
    barcode: '1',
    priceNpr: 1,
    lowStockLevel: 0,
    isActive: true,
    onHand: 0,
  };
}

describe('variant grid', () => {
  it('makes one cell per size and colour, colours as rows', () => {
    expect(gridPairs(['S', 'M'], ['Maroon', 'Navy'])).toEqual([
      ['S', 'Maroon'],
      ['M', 'Maroon'],
      ['S', 'Navy'],
      ['M', 'Navy'],
    ]);
  });

  it('a product with no sizes or colours is one variant', () => {
    expect(gridPairs([], [])).toEqual([['', '']]);
    expect(gridPairs(['Free size'], [])).toEqual([['Free size', '']]);
  });

  it('fills one price into every cell without losing typed quantities', () => {
    const pairs = gridPairs(['S', 'M'], ['Maroon']);
    const typed = { [cellKey('S', 'Maroon')]: { priceNpr: null, openingQty: 4 } };
    const filled = fillPrice(typed, pairs, 2450);
    expect(filled[cellKey('S', 'Maroon')]).toEqual({ priceNpr: 2450, openingQty: 4 });
    expect(filled[cellKey('M', 'Maroon')]).toEqual({ priceNpr: 2450, openingQty: null });
  });

  it('counts cells that still need a price', () => {
    const pairs = gridPairs(['S', 'M'], ['Maroon']);
    expect(cellsMissingPrice({}, pairs)).toBe(2);
    expect(cellsMissingPrice(fillPrice({}, pairs, 900), pairs)).toBe(0);
  });

  it('builds the API payload with cost on every variant and empty quantities as 0', () => {
    const pairs = gridPairs(['S'], ['Maroon', 'Navy']);
    const cells = fillPrice(
      { [cellKey('S', 'Navy')]: { priceNpr: null, openingQty: 2 } },
      pairs,
      950,
    );
    expect(toVariants(cells, pairs, 600)).toEqual([
      { size: 'S', colour: 'Maroon', priceNpr: 950, costNpr: 600, openingQty: 0 },
      { size: 'S', colour: 'Navy', priceNpr: 950, costNpr: 600, openingQty: 2 },
    ]);
  });

  it('adding later sends only the combinations the product does not have', () => {
    const existing = new Set([cellKey('S', 'Black'), cellKey('M', 'Black')]);
    const pairs = gridPairs(['S', 'M'], ['Black', 'Maroon']);
    expect(newPairs(pairs, existing)).toEqual([
      ['S', 'Maroon'],
      ['M', 'Maroon'],
    ]);
  });

  it('orders sizes and colours as the shop lists them, unknown ones last', () => {
    expect(inShopOrder(['L', 'S', 'XXL', 'S', ''], sizes)).toEqual(['S', 'L', 'XXL']);
  });

  it('sorts variants by colour, then size, in the shop order', () => {
    const sorted = sortVariants(
      [
        variant('L', 'Maroon'),
        variant('M', 'Black'),
        variant('S', 'Maroon'),
        variant('S', 'Black'),
      ],
      [...sizes, ...colours],
    );
    expect(sorted.map((v) => v.id)).toEqual(['S-Black', 'M-Black', 'S-Maroon', 'L-Maroon']);
  });
});
