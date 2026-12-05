// How the customer pays (plan §3a): cash with change, QR (one tick, A12), or split between them.
// Decides what is still missing before the sale can complete, and the payments to save.

import type { PaymentInRequest, RefundMethodEnum } from '@/api/model';

export type PayMethod = 'cash' | 'qr' | 'split';

export interface PaymentDraft {
  method: PayMethod;
  /** Cash handed over (Cash), or the cash part (Split). Null while empty. */
  cashNpr: number | null;
  /** The cashier has seen the QR payment arrive. */
  qrConfirmed: boolean;
}

export type Settlement =
  | { ready: true; payments: PaymentInRequest[]; changeNpr: number }
  | { ready: false; reason: 'cash_missing' | 'qr_unconfirmed' | 'split_invalid' | 'refund_unsent' }
  | { ready: false; reason: 'cash_short'; shortNpr: number };

function roundUp(amount: number, step: number): number {
  const rest = amount % step;
  return rest === 0 ? amount : amount - rest + step;
}

/**
 * The exact amount, then what the customer is likely to hand over: up to the next hundred, and the
 * next 500 and 1,000 above it. 4,450 → 4,450, 4,500, 5,000; 1,000 → 1,000, 1,500, 2,000.
 */
export function quickAmounts(totalNpr: number): number[] {
  const amounts = [
    totalNpr,
    roundUp(totalNpr, 100),
    roundUp(totalNpr + 1, 500),
    roundUp(totalNpr + 1, 1000),
  ];
  return [...new Set(amounts)].sort((a, b) => a - b);
}

export function settle(totalNpr: number, draft: PaymentDraft): Settlement {
  const cash = draft.cashNpr;
  if (draft.method === 'qr') {
    return draft.qrConfirmed
      ? { ready: true, payments: [{ method: 'QR_STATIC', amountNpr: totalNpr }], changeNpr: 0 }
      : { ready: false, reason: 'qr_unconfirmed' };
  }
  if (draft.method === 'split') {
    // Both parts must be something: all-cash or all-QR is not a split.
    if (cash === null || cash <= 0 || cash >= totalNpr) {
      return { ready: false, reason: 'split_invalid' };
    }
    if (!draft.qrConfirmed) return { ready: false, reason: 'qr_unconfirmed' };
    return {
      ready: true,
      payments: [
        { method: 'CASH', amountNpr: cash, tenderedNpr: cash },
        { method: 'QR_STATIC', amountNpr: totalNpr - cash },
      ],
      changeNpr: 0,
    };
  }
  if (cash === null) return { ready: false, reason: 'cash_missing' };
  if (cash < totalNpr) return { ready: false, reason: 'cash_short', shortNpr: totalNpr - cash };
  return {
    ready: true,
    payments: [{ method: 'CASH', amountNpr: totalNpr, tenderedNpr: cash }],
    changeNpr: cash - totalNpr,
  };
}

/** An exchange: the returned items pay `creditNpr` of the bill, first; the rest as settled. */
export function withCredit(settlement: Settlement, creditNpr: number): Settlement {
  if (!settlement.ready || creditNpr === 0) return settlement;
  return {
    ...settlement,
    payments: [{ method: 'EXCHANGE', amountNpr: creditNpr }, ...settlement.payments],
  };
}

/**
 * An exchange where the returned items cover the whole bill. What is left goes back to the
 * customer: in cash, or by QR once the cashier has sent it (R2).
 */
export function settleByExchange(
  totalNpr: number,
  giveBackNpr: number,
  refund: { method: RefundMethodEnum; sent: boolean },
): Settlement {
  if (giveBackNpr > 0 && refund.method === 'QR_STATIC' && !refund.sent) {
    return { ready: false, reason: 'refund_unsent' };
  }
  return { ready: true, payments: [{ method: 'EXCHANGE', amountNpr: totalNpr }], changeNpr: 0 };
}
