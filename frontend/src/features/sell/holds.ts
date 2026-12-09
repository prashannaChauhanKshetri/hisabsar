// Hold and Recall (plan S6): a cart put aside while the next customer is served, kept on this
// device only. Held carts older than a day are dropped: by then the customer has left.

import { useLiveQuery } from 'dexie-react-hooks';

import type { Discount } from '@/lib/bill-maths';
import { type DeviceDb, deviceDb, type HeldCart } from '@/lib/offline/db';

import type { CartCustomer, CartLine } from './cart-store';

export const HOLD_FOR_MS = 24 * 60 * 60 * 1000;

export interface CartContents {
  lines: CartLine[];
  billDiscount: Discount | null;
  customer: CartCustomer | null;
}

export interface Held extends CartContents {
  id: string;
  createdAt: string;
}

/** A stored cart, or null if it is not one this version of the Sell screen can read. */
function contentsOf(row: HeldCart): Held | null {
  const cart = row.cart as Partial<CartContents> | null;
  if (!cart || !Array.isArray(cart.lines) || cart.lines.length === 0) return null;
  return {
    id: row.id,
    createdAt: row.createdAt,
    lines: cart.lines,
    billDiscount: cart.billDiscount ?? null,
    customer: cart.customer ?? null,
  };
}

export async function holdCart(db: DeviceDb, cart: CartContents): Promise<void> {
  await db.holds.add({ id: crypto.randomUUID(), createdAt: new Date().toISOString(), cart });
}

/**
 * Takes a held cart out of the holds. The cart on screen, if not empty, is held in its place in the
 * same transaction, so a recall never loses either cart.
 */
export async function recallCart(
  db: DeviceDb,
  id: string,
  current: CartContents,
): Promise<CartContents | null> {
  return db.transaction('rw', db.holds, async () => {
    const row = await db.holds.get(id);
    const held = row && contentsOf(row);
    if (!held) return null;
    await db.holds.delete(id);
    if (current.lines.length) await holdCart(db, current);
    return { lines: held.lines, billDiscount: held.billDiscount, customer: held.customer };
  });
}

export async function pruneHolds(db: DeviceDb, now = Date.now()): Promise<void> {
  const cutoff = new Date(now - HOLD_FOR_MS).toISOString();
  await db.holds.where('createdAt').below(cutoff).delete();
}

/** Held carts, newest first. */
export function useHeldCarts(): Held[] {
  return (
    useLiveQuery(async () => {
      const rows = await deviceDb.holds.orderBy('createdAt').reverse().toArray();
      return rows.map(contentsOf).filter((h): h is Held => h !== null);
    }) ?? []
  );
}
