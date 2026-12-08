// The day as this device sees it: the server's figures, plus cash steps not sent yet (C2).

import type { CashDay, DaySummary } from '@/api/model';
import type { OutboxCashStep, OutboxPayment } from '@/lib/offline/db';

export interface DayView {
  dayUuid: string;
  openedAt: string;
  openedBy: string;
  summary: DaySummary;
  /** Only on this device so far: the server has not counted them. */
  pending: OutboxCashStep[];
  /** Credit paid back here and not sent yet (2D): counted in, like the steps. */
  payments: OutboxPayment[];
  /** The day itself is not on the server yet: no bills are counted in it. */
  openedOffline: boolean;
}

const EMPTY: Omit<DaySummary, 'floatNpr' | 'expectedCashNpr'> = {
  cashSalesNpr: 0,
  qrSalesNpr: 0,
  cashRefundsNpr: 0,
  qrRefundsNpr: 0,
  cashInNpr: 0,
  cashOutNpr: 0,
  expensesNpr: 0,
  creditSalesNpr: 0,
  creditReceivedCashNpr: 0,
  creditReceivedQrNpr: 0,
  qrNpr: 0,
  bills: 0,
  lateBills: 0,
};

/** Null when no day is open, neither on the server nor on this device. */
export function dayView(
  server: CashDay | null,
  steps: OutboxCashStep[],
  received: OutboxPayment[] = [],
): DayView | null {
  const waiting = steps.filter((s) => s.status === 'pending');
  const opening = waiting.find((s) => s.step.kind === 'OPEN');
  const base = server ?? null;
  const dayUuid = base?.clientUuid ?? opening?.clientUuid;
  if (!dayUuid) return null;

  // A step the server already has can still be listed here for a moment, until the device hears
  // back: count it once, as the server's.
  const onServer = new Set(base?.movements.map((m) => m.clientUuid));
  const pending = waiting.filter(
    (s) => s.step.kind !== 'OPEN' && s.step.dayUuid === dayUuid && !onServer.has(s.clientUuid),
  );
  const add = (kind: string) =>
    pending.filter((s) => s.step.kind === kind).reduce((n, s) => n + s.step.amountNpr, 0);
  const floatNpr = base?.summary.floatNpr ?? opening?.step.amountNpr ?? 0;
  const known = base?.summary ?? { ...EMPTY, floatNpr, expectedCashNpr: floatNpr };
  const cashIn = add('CASH_IN');
  const cashOut = add('CASH_OUT');
  const expenses = add('EXPENSE');
  const payments = received.filter((p) => p.status === 'pending');
  const paid = (method: OutboxPayment['method']) =>
    payments.filter((p) => p.method === method).reduce((n, p) => n + p.amountNpr, 0);
  const creditCash = paid('CASH');
  const creditQr = paid('QR');
  return {
    dayUuid,
    openedAt: base?.openedAt ?? opening?.step.at ?? '',
    openedBy: base?.openedBy ?? '',
    summary: {
      ...known,
      cashInNpr: known.cashInNpr + cashIn,
      cashOutNpr: known.cashOutNpr + cashOut,
      expensesNpr: known.expensesNpr + expenses,
      creditReceivedCashNpr: known.creditReceivedCashNpr + creditCash,
      creditReceivedQrNpr: known.creditReceivedQrNpr + creditQr,
      qrNpr: known.qrNpr + creditQr,
      expectedCashNpr: known.expectedCashNpr + cashIn - cashOut - expenses + creditCash,
    },
    pending,
    payments,
    openedOffline: base === null,
  };
}
