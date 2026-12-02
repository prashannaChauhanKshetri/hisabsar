import { cellKey, cellsMissingPrice, fillPrice, gridPairs, toVariants } from './variant-grid';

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
});
