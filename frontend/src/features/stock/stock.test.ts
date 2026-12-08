import { describe, expect, it } from 'vitest';

import type { StockItem } from '@/api/model';

import { findItems, sizeAndColour } from '@/lib/shop-items';

import { countOne, differences, setCounted } from './count';
import { groupByDesign, stockStatus } from './stock';

function item(over: Partial<StockItem> = {}): StockItem {
  return {
    variantId: 'v1',
    productId: 'p1',
    name: 'Cotton kurtha',
    nameNe: 'सुती कुर्था',
    code: 'IK-101',
    category: 'Indian Kurtha',
    size: 'M',
    colour: 'Maroon',
    barcode: '2000001',
    priceNpr: 1650,
    onHand: 3,
    lowStockLevel: 2,
    costNpr: null,
    ...over,
  };
}

describe('groupByDesign', () => {
  it('keeps each design’s sizes and colours together, in the order given', () => {
    const groups = groupByDesign([
      item({ variantId: 'a' }),
      item({ variantId: 'b', size: 'L' }),
      item({ variantId: 'c', productId: 'p2', code: 'PK-201' }),
    ]);
    expect(groups.map((g) => [g.code, g.items.map((i) => i.variantId)])).toEqual([
      ['IK-101', ['a', 'b']],
      ['PK-201', ['c']],
    ]);
  });

  it('joins a design cut across two pages', () => {
    const page1 = [item({ variantId: 'a' })];
    const page2 = [item({ variantId: 'b' })];
    expect(groupByDesign([...page1, ...page2])).toHaveLength(1);
  });
});

describe('stockStatus', () => {
  it.each([
    [-1, 'below'],
    [0, 'out'],
    [1, 'low'],
    [2, 'low'],
    [3, null],
  ])('%i on hand with a low level of 2 is %s', (onHand, status) => {
    expect(stockStatus({ onHand, lowStockLevel: 2 })).toBe(status);
  });
});

describe('sizeAndColour', () => {
  it('names the colour and size, or nothing for a single item', () => {
    expect(sizeAndColour(item())).toBe('Maroon · M');
    expect(sizeAndColour(item({ size: '', colour: '' }))).toBe('');
  });
});

describe('counting', () => {
  it('counts one more on each scan, newest scan on top', () => {
    let counted = countOne([], item({ variantId: 'a' }));
    counted = countOne(counted, item({ variantId: 'b' }));
    counted = countOne(counted, item({ variantId: 'a' }));
    expect(counted.map((c) => [c.variantId, c.counted])).toEqual([
      ['a', 2],
      ['b', 1],
    ]);
  });

  it('takes a typed number as whole pieces, never below zero', () => {
    const counted = countOne([], item());
    expect(setCounted(counted, 'v1', 4.7)[0]?.counted).toBe(4);
    expect(setCounted(counted, 'v1', -3)[0]?.counted).toBe(0);
  });

  it('lists what differs first, most off first, then what matches', () => {
    let counted = countOne([], item({ variantId: 'same' }));
    counted = countOne(counted, item({ variantId: 'short' }));
    counted = countOne(counted, item({ variantId: 'extra' }));
    counted = setCounted(counted, 'extra', 5);
    const books = [
      { variantId: 'same', onHand: 1 },
      { variantId: 'short', onHand: 2 },
      { variantId: 'extra', onHand: 1 },
    ];
    expect(differences(counted, books).map((d) => [d.variantId, d.expected, d.off])).toEqual([
      ['extra', 1, 4],
      ['short', 2, -1],
      ['same', 1, 0],
    ]);
  });
});

describe('findItems', () => {
  const items = [
    item({ variantId: 'a' }),
    item({
      variantId: 'b',
      productId: 'p2',
      code: 'PK-201',
      name: 'Lawn kurtha',
      nameNe: 'लन कुर्था',
    }),
  ];

  it('finds by design code, name in either language, or barcode', () => {
    expect(findItems(items, 'pk-2').map((i) => i.variantId)).toEqual(['b']);
    expect(findItems(items, 'LAWN').map((i) => i.variantId)).toEqual(['b']);
    expect(findItems(items, 'सुती').map((i) => i.variantId)).toEqual(['a']);
    expect(findItems(items, '2000001')).toHaveLength(2);
    expect(findItems(items, '  ')).toEqual([]);
  });
});
