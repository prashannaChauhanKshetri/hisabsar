// How the customer pays (plan §3a): cash with change, QR (one tick, A12), split between them, or
// on credit (2D) with perhaps a part paid now. Decides what is still missing before the sale can
// complete, and the payments to save.

import type { PaymentInRequest, RefundMethodEnum } from '@/api/model';

export type PayMethod = 'cash' | 'qr' | 'split' | 'credit';

export interface PaymentDraft {
  method: PayMethod;
  /** Cash handed over (Cash), the cash part (Split), or the part paid now (Credit). Null while empty. */
  cashNpr: number | null;
  /** The cashier has seen the QR payment arrive. */
  qrConfirmed: boolean;
  /** Credit: how the part paid now is paid. */
  paidNowBy?: 'cash' | 'qr';
}

export type Settlement =
  | { ready: true; payments: PaymentInRequest[]; changeNpr: number }
  | {
      ready: false;
      reason:
        | 'cash_missing'
        | 'qr_unconfirmed'
        | 'split_invalid'
        | 'refund_unsent'
        | 'credit_needs_customer'
        | 'credit_invalid';
    }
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

/**
 * `hasCustomer`: the bill names a customer, which credit needs (2D). Credit with a part paid now is
 * the other split: e.g. NPR 2,000 in cash now, NPR 3,500 on credit.
 */
export function settle(totalNpr: number, draft: PaymentDraft, hasCustomer = false): Settlement {
  const cash = draft.cashNpr;
  if (draft.method === 'credit') {
    if (!hasCustomer) return { ready: false, reason: 'credit_needs_customer' };
    const now = cash ?? 0;
    // Paying it all now is not credit.
    if (now < 0 || now >= totalNpr) return { ready: false, reason: 'credit_invalid' };
    const credit: PaymentInRequest = { method: 'CREDIT', amountNpr: totalNpr - now };
    if (now === 0) return { ready: true, payments: [credit], changeNpr: 0 };
    if (draft.paidNowBy === 'qr') {
      if (!draft.qrConfirmed) return { ready: false, reason: 'qr_unconfirmed' };
      return {
        ready: true,
        payments: [{ method: 'QR_STATIC', amountNpr: now }, credit],
        changeNpr: 0,
      };
    }
    return {
      ready: true,
      payments: [{ method: 'CASH', amountNpr: now, tenderedNpr: now }, credit],
      changeNpr: 0,
    };
  }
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
