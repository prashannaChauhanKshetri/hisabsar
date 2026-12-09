import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { SyncProduct, SyncVariant } from '@/api/model';
import { DeviceDb } from '@/lib/offline/db';

import { type CartItem, itemCount, MAX_QTY, useCart } from './cart-store';
import { holdCart, HOLD_FOR_MS, pruneHolds, recallCart } from './holds';
import { RECENT_MAX, useRecent } from './recent';
import { matchProducts, variantByBarcode } from './search';

const item = (variantId: string, unitPriceNpr = 2500): CartItem => ({
  variantId,
  productId: 'p1',
  name: 'Indian Kurtha',
  nameNe: '',
  code: 'A-12',
  size: 'M',
  colour: 'Black',
  thumbUrl: null,
  unitPriceNpr,
});

describe('cart', () => {
  beforeEach(() => {
    useCart.getState().clear();
  });

  it('adds the same size and colour again as one line with a higher quantity', () => {
    const { add } = useCart.getState();
    add(item('v1'));
    add(item('v2'));
    add(item('v1'));
    const { lines, lastAdded } = useCart.getState();
    expect(lines.map((l) => [l.variantId, l.qty])).toEqual([
      ['v1', 2],
      ['v2', 1],
    ]);
    expect(lastAdded?.variantId).toBe('v1');
    expect(itemCount(lines)).toBe(3);
  });

  it('keeps quantities between 1 and the server limit', () => {
    const { add, setQty } = useCart.getState();
    add(item('v1'));
    setQty('v1', 0);
    expect(useCart.getState().lines[0]?.qty).toBe(1);
    setQty('v1', 5000);
    expect(useCart.getState().lines[0]?.qty).toBe(MAX_QTY);
  });

  it('never lets a rupee discount be more than the line, even after the quantity drops', () => {
    const { add, setQty, setLineDiscount } = useCart.getState();
    add(item('v1', 1000));
    setQty('v1', 3);
    setLineDiscount('v1', { type: 'npr', value: 2500 });
    setQty('v1', 2);
    expect(useCart.getState().lines[0]?.discount).toEqual({ type: 'npr', value: 2000 });
  });

  it('drops the bill discount with the last line', () => {
    const { add, setBillDiscount, remove } = useCart.getState();
    add(item('v1'));
    setBillDiscount({ type: 'percent', value: 10 });
    remove('v1');
    expect(useCart.getState().billDiscount).toBeNull();
  });

  it('puts a removed line back where it was, with the bill discount it took away', () => {
    const { add, setQty, setBillDiscount, remove, undoRemove } = useCart.getState();
    add(item('v1'));
    add(item('v2'));
    setQty('v1', 3);
    remove('v1');
    undoRemove();
    expect(useCart.getState().lines.map((l) => [l.variantId, l.qty])).toEqual([
      ['v1', 3],
      ['v2', 1],
    ]);
    expect(useCart.getState().removed).toBeNull();

    remove('v1');
    setBillDiscount({ type: 'percent', value: 10 });
    remove('v2');
    expect(useCart.getState().billDiscount).toBeNull();
    undoRemove();
    expect(useCart.getState().billDiscount).toEqual({ type: 'percent', value: 10 });
  });

  it('does not put back a line that was added again since', () => {
    const { add, remove, undoRemove } = useCart.getState();
    add(item('v1'));
    remove('v1');
    add(item('v1'));
    undoRemove();
    expect(useCart.getState().lines.map((l) => [l.variantId, l.qty])).toEqual([['v1', 1]]);
  });

  it('steps the quantity of the line last added, never below 1', () => {
    const { add, step } = useCart.getState();
    add(item('v1'));
    add(item('v2'));
    add(item('v1'));
    step(1);
    expect(useCart.getState().lines.map((l) => l.qty)).toEqual([3, 1]);
    step(-1);
    step(-1);
    step(-1);
    expect(useCart.getState().lines.map((l) => l.qty)).toEqual([1, 1]);
  });
});

describe('search', () => {
  const product = (id: string, name: string, code: string, extra: Partial<SyncProduct> = {}) =>
    ({
      id,
      name,
      nameNe: '',
      code,
      fabric: '',
      categoryId: null,
      isActive: true,
      thumbUrl: null,
      ...extra,
    }) satisfies SyncProduct;
  const products = [
    product('1', 'Plain kurtha', 'B-7', { fabric: 'Cotton' }),
    product('2', 'Pakistani lawn kurtha', 'A-120', { categoryId: 'pk' }),
    product('3', 'Silk saree', 'A-12', { nameNe: 'रेशमी साडी' }),
  ];

  it('puts an exact design code first, then codes that start with it', () => {
    expect(matchProducts(products, 'a-12', null).map((p) => p.id)).toEqual(['3', '2']);
  });

  it('needs every word, in the name, Nepali name, code or fabric', () => {
    expect(matchProducts(products, 'kurtha cotton', null).map((p) => p.id)).toEqual(['1']);
    expect(matchProducts(products, 'साडी', null).map((p) => p.id)).toEqual(['3']);
  });

  it('narrows to a category', () => {
    expect(matchProducts(products, 'kurtha', 'pk').map((p) => p.id)).toEqual(['2']);
  });

  it('finds a variant only by its whole barcode', () => {
    const variants = [{ id: 'v1', barcode: '20000012' }] as SyncVariant[];
    expect(variantByBarcode(variants, ' 20000012 ')?.id).toBe('v1');
    expect(variantByBarcode(variants, '2000001')).toBeUndefined();
    expect(variantByBarcode(variants, 'kurtha')).toBeUndefined();
  });
});

describe('hold and recall', () => {
  let db: DeviceDb;
  const line = { ...item('v1'), qty: 2, discount: null };

  beforeEach(() => {
    db = new DeviceDb(`test-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    await db.delete();
  });

  it('recalls a held cart, with its customer, and holds the one on screen in its place', async () => {
    const sita = { id: 'c1', name: 'Sita Sharma', phone: '9858021234' };
    await holdCart(db, {
      lines: [line],
      billDiscount: { type: 'percent', value: 5 },
      customer: sita,
    });
    const [held] = await db.holds.toArray();
    const current = { lines: [{ ...line, variantId: 'v2' }], billDiscount: null, customer: null };

    const recalled = await recallCart(db, held?.id ?? '', current);

    expect(recalled).toEqual({
      lines: [line],
      billDiscount: { type: 'percent', value: 5 },
      customer: sita,
    });
    const left = await db.holds.toArray();
    expect(left.map((h) => (h.cart as typeof current).lines[0]?.variantId)).toEqual(['v2']);
  });

  it('forgets carts held for more than a day', async () => {
    await holdCart(db, { lines: [line], billDiscount: null, customer: null });
    await pruneHolds(db, Date.now() + HOLD_FOR_MS - 60_000);
    expect(await db.holds.count()).toBe(1);
    await pruneHolds(db, Date.now() + HOLD_FOR_MS + 60_000);
    expect(await db.holds.count()).toBe(0);
  });
});

describe('recent products', () => {
  it('puts the products of the last sale first, once each, and keeps at most a few', () => {
    useRecent.setState({ productIds: [] });
    const { sold } = useRecent.getState();
    sold(['p1', 'p2']);
    sold(['p3', 'p1', 'p1']);
    expect(useRecent.getState().productIds).toEqual(['p3', 'p1', 'p2']);
    sold(Array.from({ length: RECENT_MAX + 5 }, (_, i) => `x${String(i)}`));
    expect(useRecent.getState().productIds).toHaveLength(RECENT_MAX);
  });
});
