// An exchange in progress (plan 1D.4): items chosen on the Bills page, paid for on Sell. Kept in
// localStorage, like the cart, so a reload in between loses nothing.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { ExchangeInRequest } from '@/api/model';

export interface ExchangeItem {
  saleLineId: string;
  qty: number;
  damaged: boolean;
  name: string;
  nameNe: string;
  size: string;
  colour: string;
}

export interface Exchange {
  saleId: string;
  billNo: string;
  items: ExchangeItem[];
  /** What the customer paid for the items: it pays for the new ones. */
  creditNpr: number;
}

interface ExchangeState {
  exchange: Exchange | null;
  start: (exchange: Exchange) => void;
  clear: () => void;
}

export const useExchange = create<ExchangeState>()(
  persist(
    (set) => ({
      exchange: null,
      start: (exchange) => {
        set({ exchange });
      },
      clear: () => {
        set({ exchange: null });
      },
    }),
    { name: 'hs-exchange', version: 1 },
  ),
);

/** What the new bill carries to the server. `refundMethod` is for the difference, if any. */
export function exchangeRequest(
  exchange: Exchange,
  refundMethod: ExchangeInRequest['refundMethod'],
): ExchangeInRequest {
  return {
    saleId: exchange.saleId,
    lines: exchange.items.map(({ saleLineId, qty, damaged }) => ({ saleLineId, qty, damaged })),
    refundMethod,
  };
}
