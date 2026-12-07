// What this device last heard about its counter's day (1E): open or not. Kept in localStorage so
// Sell can remind "Open the day" without the network. The Cash page and the sync engine update it.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { CashDay } from '@/api/model';

interface Known {
  day: CashDay | null;
  /** When the server said so (ISO). */
  at: string;
}

interface CashDayState {
  known: Record<string, Known>;
  remember: (registerId: string, day: CashDay | null) => void;
}

export const useCashDayCache = create<CashDayState>()(
  persist(
    (set) => ({
      known: {},
      remember: (registerId, day) => {
        set((s) => ({
          known: { ...s.known, [registerId]: { day, at: new Date().toISOString() } },
        }));
      },
    }),
    { name: 'hs-cash-day', version: 1 },
  ),
);
