import type { LabelItem } from '@/components/ui/labels/Label';
import { addLines, expand, MAX_QTY, totalLabels, variantText } from './queue';

function item(variantId: string): LabelItem {
  return {
    variantId,
    barcode: '20000001',
    name: 'Cotton kurta',
    code: 'A-12',
    size: 'S',
    colour: 'Black',
    priceNpr: 1500,
  };
}

describe('label queue', () => {
  it('starts a line at the stock on hand, at least one, at most the cap', () => {
    const queue = addLines(
      [],
      [
        { item: item('a'), onHand: 3 },
        { item: item('b'), onHand: 0 },
        { item: item('c'), onHand: -2 },
        { item: item('d'), onHand: 5000 },
      ],
    );
    expect(queue.map((l) => l.qty)).toEqual([3, 1, 1, MAX_QTY]);
  });

  it('never adds a variant twice; the existing count is kept', () => {
    // Added with 2 in stock, then changed by hand to 7.
    const edited = [{ item: item('a'), qty: 7 }];
    const again = addLines(edited, [
      { item: item('a'), onHand: 2 },
      { item: item('b'), onHand: 1 },
    ]);
    expect(again.map((l) => [l.item.variantId, l.qty])).toEqual([
      ['a', 7],
      ['b', 1],
    ]);
  });

  it('expands to one item per printed label, in list order', () => {
    const queue = [
      { item: item('a'), qty: 2 },
      { item: item('b'), qty: 1 },
    ];
    expect(totalLabels(queue)).toBe(3);
    expect(expand(queue).map((i) => i.variantId)).toEqual(['a', 'a', 'b']);
  });

  it('names a variant by colour then size, and a single item by nothing', () => {
    expect(variantText({ colour: 'Black', size: 'S' })).toBe('Black S');
    expect(variantText({ colour: '', size: 'Free size' })).toBe('Free size');
    expect(variantText({ colour: '', size: '' })).toBe('');
  });
});
