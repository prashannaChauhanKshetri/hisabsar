// A stock count in progress: what was counted so far, kept on the device until it is posted.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { StockItem } from '@/api/model';

/** One counted item, with what is needed to show it without asking the server again. */
export interface CountedItem {
  variantId: string;
  name: string;
  nameNe: string;
  code: string;
  size: string;
  colour: string;
  barcode: string;
  counted: number;
}

/** The API's limit on one count. */
export const MAX_COUNT_LINES = 2000;
export const MAX_PIECES = 100_000;

/** One more of this item. The item goes to the top, where the person scanning is looking. */
export function countOne(items: readonly CountedItem[], item: StockItem): CountedItem[] {
  const found = items.find((i) => i.variantId === item.variantId);
  const rest = items.filter((i) => i.variantId !== item.variantId);
  if (found) return [{ ...found, counted: Math.min(found.counted + 1, MAX_PIECES) }, ...rest];
  const { variantId, name, nameNe, code, size, colour, barcode } = item;
  return [{ variantId, name, nameNe, code, size, colour, barcode, counted: 1 }, ...rest];
}

export function setCounted(
  items: readonly CountedItem[],
  variantId: string,
  counted: number,
): CountedItem[] {
  const pieces = Math.max(0, Math.min(Math.trunc(counted), MAX_PIECES));
  return items.map((i) => (i.variantId === variantId ? { ...i, counted: pieces } : i));
}

export interface Difference extends CountedItem {
  /** What the books say now. */
  expected: number;
  /** Counted less expected: what posting the count will put in (+) or take out (−). */
  off: number;
}

/**
 * The counted items against the books, those that differ first (most off first), then those that
 * match, each in the order they were counted.
 */
export function differences(
  items: readonly CountedItem[],
  books: readonly Pick<StockItem, 'variantId' | 'onHand'>[],
): Difference[] {
  const onHand = new Map(books.map((b) => [b.variantId, b.onHand]));
  const rows = items.map((i) => {
    const expected = onHand.get(i.variantId) ?? 0;
    return { ...i, expected, off: i.counted - expected };
  });
  const off = rows.filter((r) => r.off !== 0).sort((a, b) => Math.abs(b.off) - Math.abs(a.off));
  return [...off, ...rows.filter((r) => r.off === 0)];
}

interface CountDraft {
  /** Sent with the count, so posting it twice (a retry) saves it once. */
  clientUuid: string;
  items: CountedItem[];
  countOne: (item: StockItem) => void;
  setCounted: (variantId: string, counted: number) => void;
  remove: (variantId: string) => void;
  /** After posting, or to start over. */
  clear: () => void;
}

/** The count in progress on this device. A reload or a dropped connection loses nothing. */
export const useCountDraft = create<CountDraft>()(
  persist(
    (set) => ({
      clientUuid: crypto.randomUUID(),
      items: [],
      countOne: (item) => {
        set((s) => ({ items: countOne(s.items, item) }));
      },
      setCounted: (variantId, counted) => {
        set((s) => ({ items: setCounted(s.items, variantId, counted) }));
      },
      remove: (variantId) => {
        set((s) => ({ items: s.items.filter((i) => i.variantId !== variantId) }));
      },
      clear: () => {
        set({ clientUuid: crypto.randomUUID(), items: [] });
      },
    }),
    { name: 'hs-stock-count', version: 1 },
  ),
);

/** Typed search while counting: name (either language) or design code, a few at a time. */
export function findItems(items: readonly StockItem[], query: string, max = 20): StockItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return items
    .filter(
      (i) =>
        i.barcode === q ||
        i.code.toLowerCase().includes(q) ||
        i.name.toLowerCase().includes(q) ||
        i.nameNe.includes(q),
    )
    .slice(0, max);
}
