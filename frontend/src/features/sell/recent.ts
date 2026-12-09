// Products sold on this counter, newest first (plan §12.5 rule 2: recent products on the POS).
// Kept on the device, like held carts: what this counter sells is what it is likely to sell next.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const RECENT_MAX = 24;

interface RecentState {
  productIds: string[];
  /** A sale was made: its products move to the front. */
  sold: (productIds: string[]) => void;
}

export const useRecent = create<RecentState>()(
  persist(
    (set) => ({
      productIds: [],
      sold: (productIds) => {
        set((state) => ({
          productIds: [...new Set([...productIds, ...state.productIds])].slice(0, RECENT_MAX),
        }));
      },
    }),
    { name: 'hs-recent-products', version: 1 },
  ),
);
