// The cart at the counter. Kept in localStorage, so a reload or a closed tab never loses a
// half-made bill. Prices are fixed when an item is added: that is the price the customer was told.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { Discount } from '@/lib/bill-maths';

export interface CartItem {
  variantId: string;
  productId: string;
  name: string;
  nameNe: string;
  code: string;
  size: string;
  colour: string;
  thumbUrl: string | null;
  unitPriceNpr: number;
}

export interface CartLine extends CartItem {
  qty: number;
  discount: Discount | null;
}

export const MAX_QTY = 999; // the server's limit per line

interface Removed {
  line: CartLine;
  index: number;
  /** Removing the last line drops the bill discount too; undo brings it back. */
  billDiscount: Discount | null;
  at: number;
}

/** The customer the bill names (2D): anyone, on credit or not, so their history builds up. */
export interface CartCustomer {
  id: string;
  name: string;
  phone: string;
}

interface CartState {
  lines: CartLine[];
  billDiscount: Discount | null;
  customer: CartCustomer | null;
  /** The line to highlight; `at` restarts the highlight when the same line is added again. */
  lastAdded: { variantId: string; at: number } | null;
  /** The line just removed, kept a few seconds so it can be put back (plan §12.5 rule 6). */
  removed: Removed | null;
  add: (item: CartItem) => void;
  setQty: (variantId: string, qty: number) => void;
  /** + and − keys: one more or one less of the line last added (or the last line). */
  step: (delta: 1 | -1) => void;
  remove: (variantId: string) => void;
  undoRemove: () => void;
  forgetRemoved: () => void;
  setLineDiscount: (variantId: string, discount: Discount | null) => void;
  setBillDiscount: (discount: Discount | null) => void;
  setCustomer: (customer: CartCustomer | null) => void;
  /** Replace the whole cart, e.g. when a held cart is recalled. */
  load: (lines: CartLine[], billDiscount: Discount | null, customer?: CartCustomer | null) => void;
  clear: () => void;
}

/** A rupee discount can never be more than what it is taken from. */
function fits(discount: Discount | null, amount: number): Discount | null {
  if (!discount || discount.type === 'percent') return discount;
  return discount.value > amount ? { ...discount, value: amount } : discount;
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      billDiscount: null,
      customer: null,
      lastAdded: null,
      removed: null,
      add: (item) => {
        set((state) => {
          const existing = state.lines.find((l) => l.variantId === item.variantId);
          const lines = existing
            ? state.lines.map((l) =>
                l === existing ? { ...l, qty: Math.min(l.qty + 1, MAX_QTY) } : l,
              )
            : [...state.lines, { ...item, qty: 1, discount: null }];
          return { lines, lastAdded: { variantId: item.variantId, at: Date.now() } };
        });
      },
      setQty: (variantId, qty) => {
        const next = Math.min(Math.max(Math.trunc(qty), 1), MAX_QTY);
        set((state) => ({
          lines: state.lines.map((l) =>
            l.variantId === variantId
              ? { ...l, qty: next, discount: fits(l.discount, l.unitPriceNpr * next) }
              : l,
          ),
        }));
      },
      step: (delta) => {
        set((state) => {
          const target =
            state.lines.find((l) => l.variantId === state.lastAdded?.variantId) ??
            state.lines.at(-1);
          if (!target) return state;
          const qty = Math.min(Math.max(target.qty + delta, 1), MAX_QTY);
          return {
            lines: state.lines.map((l) =>
              l === target ? { ...l, qty, discount: fits(l.discount, l.unitPriceNpr * qty) } : l,
            ),
          };
        });
      },
      remove: (variantId) => {
        set((state) => {
          const index = state.lines.findIndex((l) => l.variantId === variantId);
          const line = state.lines[index];
          if (!line) return state;
          const lines = state.lines.filter((l) => l !== line);
          return {
            lines,
            billDiscount: lines.length ? state.billDiscount : null,
            removed: { line, index, billDiscount: state.billDiscount, at: Date.now() },
          };
        });
      },
      undoRemove: () => {
        set((state) => {
          const { removed } = state;
          // Added again in the meantime (a scan): the line is there already, nothing to put back.
          if (!removed || state.lines.some((l) => l.variantId === removed.line.variantId)) {
            return { removed: null };
          }
          const lines = [...state.lines];
          lines.splice(Math.min(removed.index, lines.length), 0, removed.line);
          return {
            lines,
            billDiscount: state.lines.length ? state.billDiscount : removed.billDiscount,
            removed: null,
          };
        });
      },
      forgetRemoved: () => {
        set({ removed: null });
      },
      setLineDiscount: (variantId, discount) => {
        set((state) => ({
          lines: state.lines.map((l) =>
            l.variantId === variantId
              ? { ...l, discount: fits(discount, l.unitPriceNpr * l.qty) }
              : l,
          ),
        }));
      },
      setBillDiscount: (billDiscount) => {
        set({ billDiscount });
      },
      setCustomer: (customer) => {
        set({ customer });
      },
      load: (lines, billDiscount, customer = null) => {
        set({ lines, billDiscount, customer, lastAdded: null, removed: null });
      },
      clear: () => {
        set({ lines: [], billDiscount: null, customer: null, lastAdded: null, removed: null });
      },
    }),
    {
      name: 'hs-cart',
      version: 1,
      partialize: ({ lines, billDiscount, customer }) => ({ lines, billDiscount, customer }),
    },
  ),
);

export function itemCount(lines: CartLine[]): number {
  return lines.reduce((n, l) => n + l.qty, 0);
}
