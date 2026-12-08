import type { StockItem } from '@/api/model';

import {
  addOne,
  costAfter,
  type DraftLine,
  emptyDraft,
  lineVat,
  MAX_QTY,
  missing,
  paidNow,
  totals,
} from './draft';

const item = (variantId: string, costNpr: number | null = 1150): StockItem => ({
  variantId,
  productId: 'p',
  name: 'Cotton kurtha',
  nameNe: 'सुती कुर्था',
  code: 'IK-103',
  category: '',
  size: 'M',
  colour: 'Maroon',
  barcode: '20000011',
  priceNpr: 2450,
  onHand: 3,
  lowStockLevel: 2,
  costNpr,
});

const line = (qty: number, unitCostNpr: number | null): DraftLine => ({
  ...addOne([], item('x'))[0]!,
  qty,
  unitCostNpr,
});

describe('adding scanned items', () => {
  it('starts a new item at one piece with its last cost, on top', () => {
    const lines = addOne(addOne([], item('a')), item('b', null));
    expect(lines.map((l) => [l.variantId, l.qty, l.unitCostNpr])).toEqual([
      ['b', 1, null],
      ['a', 1, 1150],
    ]);
  });

  it('counts the same tag again as one more piece and moves it to the top', () => {
    const lines = addOne(addOne(addOne([], item('a')), item('b')), item('a'));
    expect(lines.map((l) => [l.variantId, l.qty])).toEqual([
      ['a', 2],
      ['b', 1],
    ]);
    const full = [{ ...lines[0]!, qty: MAX_QTY }];
    expect(addOne(full, item('a'))[0]!.qty).toBe(MAX_QTY);
  });
});

describe('adding up the bill', () => {
  it('rounds VAT half up per line, as the server does', () => {
    // 3 x 1,155 = 3,465 at 13 % = 450.45 -> 450; 1 x 1,155 = 150.15 -> 150
    expect(lineVat(3465, 1300)).toBe(450);
    expect(totals([line(3, 1155), line(1, 1155)], 1300)).toEqual({
      pieces: 4,
      subtotalNpr: 4620,
      vatNpr: 600,
      totalNpr: 5220,
    });
    expect(totals([line(3, 1155)], 0).vatNpr).toBe(0);
    expect(totals([line(2, null)], 1300).subtotalNpr).toBe(0);
  });

  it('counts VAT in the new cost only when the shop says so', () => {
    expect(costAfter(1155, 1300, false)).toBe(1155);
    expect(costAfter(1155, 1300, true)).toBe(1305);
  });

  it('pays all, part or nothing now', () => {
    expect(paidNow({ paid: 'all', partNpr: null }, 5000)).toBe(5000);
    expect(paidNow({ paid: 'none', partNpr: 100 }, 5000)).toBe(0);
    expect(paidNow({ paid: 'part', partNpr: 2000 }, 5000)).toBe(2000);
    expect(paidNow({ paid: 'part', partNpr: 9000 }, 5000)).toBe(5000);
  });
});

describe('what is still missing', () => {
  it('asks for the supplier, bill number, date, items and every cost', () => {
    expect(missing(emptyDraft(), 0)).toEqual(['supplier', 'refNo', 'billedOn', 'lines']);
    const draft = {
      ...emptyDraft(),
      supplierId: 's',
      refNo: '4471',
      billedOn: '2026-12-08',
      lines: [line(1, null)],
    };
    expect(missing(draft, 0)).toEqual(['cost']);
    expect(missing({ ...draft, lines: [line(1, 1000)] }, 1000)).toEqual([]);
  });

  it('wants a part payment between nothing and the total', () => {
    const draft = {
      ...emptyDraft(),
      supplierId: 's',
      refNo: '1',
      billedOn: '2026-12-08',
      lines: [line(1, 1000)],
      paid: 'part' as const,
    };
    expect(missing({ ...draft, partNpr: null }, 1000)).toEqual(['part']);
    expect(missing({ ...draft, partNpr: 1000 }, 1000)).toEqual(['part']);
    expect(missing({ ...draft, partNpr: 400 }, 1000)).toEqual([]);
  });
});
