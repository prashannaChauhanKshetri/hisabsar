import { describe, expect, it } from 'vitest';

import { quickAmounts, settle, settleByExchange, withCredit } from './payment';

describe('quick amounts', () => {
  it('offers the exact amount, then the next hundred, 500 and 1,000 up', () => {
    expect(quickAmounts(4450)).toEqual([4450, 4500, 5000]);
    expect(quickAmounts(1200)).toEqual([1200, 1500, 2000]);
    expect(quickAmounts(2000)).toEqual([2000, 2500, 3000]);
    expect(quickAmounts(1000)).toEqual([1000, 1500, 2000]);
    expect(quickAmounts(35)).toEqual([35, 100, 500, 1000]);
  });
});

describe('settle', () => {
  const cash = (cashNpr: number | null) => ({
    method: 'cash' as const,
    cashNpr,
    qrConfirmed: false,
  });

  it('gives change from the cash handed over', () => {
    expect(settle(4450, cash(5000))).toEqual({
      ready: true,
      payments: [{ method: 'CASH', amountNpr: 4450, tenderedNpr: 5000 }],
      changeNpr: 550,
    });
  });

  it('says how much more cash is needed', () => {
    expect(settle(4450, cash(4400))).toEqual({ ready: false, reason: 'cash_short', shortNpr: 50 });
    expect(settle(4450, cash(null))).toEqual({ ready: false, reason: 'cash_missing' });
  });

  it('takes QR only once the cashier has ticked it', () => {
    const qr = { method: 'qr' as const, cashNpr: null, qrConfirmed: false };
    expect(settle(4450, qr)).toEqual({ ready: false, reason: 'qr_unconfirmed' });
    expect(settle(4450, { ...qr, qrConfirmed: true })).toEqual({
      ready: true,
      payments: [{ method: 'QR_STATIC', amountNpr: 4450 }],
      changeNpr: 0,
    });
  });

  it('splits into a cash part and the rest by QR', () => {
    const split = { method: 'split' as const, cashNpr: 2000, qrConfirmed: true };
    expect(settle(4450, split)).toEqual({
      ready: true,
      payments: [
        { method: 'CASH', amountNpr: 2000, tenderedNpr: 2000 },
        { method: 'QR_STATIC', amountNpr: 2450 },
      ],
      changeNpr: 0,
    });
    for (const cashNpr of [null, 0, 4450, 5000]) {
      expect(settle(4450, { ...split, cashNpr })).toEqual({
        ready: false,
        reason: 'split_invalid',
      });
    }
  });
});

describe('exchanges', () => {
  it('pays with the returned items first, then as settled', () => {
    const rest = settle(1450, { method: 'cash', cashNpr: 1500, qrConfirmed: false });
    expect(withCredit(rest, 1000)).toEqual({
      ready: true,
      payments: [
        { method: 'EXCHANGE', amountNpr: 1000 },
        { method: 'CASH', amountNpr: 1450, tenderedNpr: 1500 },
      ],
      changeNpr: 50,
    });
  });

  it('gives the difference back in cash, or by QR once it is sent', () => {
    const paid = { ready: true, payments: [{ method: 'EXCHANGE', amountNpr: 800 }], changeNpr: 0 };
    expect(settleByExchange(800, 200, { method: 'CASH', sent: false })).toEqual(paid);
    expect(settleByExchange(800, 200, { method: 'QR_STATIC', sent: false })).toEqual({
      ready: false,
      reason: 'refund_unsent',
    });
    expect(settleByExchange(800, 200, { method: 'QR_STATIC', sent: true })).toEqual(paid);
  });
});

describe('credit (2D)', () => {
  const credit = (
    cashNpr: number | null,
    paidNowBy: 'cash' | 'qr' = 'cash',
    qrConfirmed = false,
  ) => ({
    method: 'credit' as const,
    cashNpr,
    qrConfirmed,
    paidNowBy,
  });

  it('needs a named customer', () => {
    expect(settle(5500, credit(null))).toEqual({ ready: false, reason: 'credit_needs_customer' });
  });

  it('puts the whole bill on credit when nothing is paid now', () => {
    expect(settle(5500, credit(null), true)).toEqual({
      ready: true,
      payments: [{ method: 'CREDIT', amountNpr: 5500 }],
      changeNpr: 0,
    });
  });

  it('splits: a part paid now in cash, the rest on credit', () => {
    expect(settle(5500, credit(2000), true)).toEqual({
      ready: true,
      payments: [
        { method: 'CASH', amountNpr: 2000, tenderedNpr: 2000 },
        { method: 'CREDIT', amountNpr: 3500 },
      ],
      changeNpr: 0,
    });
  });

  it('a part paid now by QR waits for the tick', () => {
    expect(settle(5500, credit(2000, 'qr'), true)).toEqual({
      ready: false,
      reason: 'qr_unconfirmed',
    });
    expect(settle(5500, credit(2000, 'qr', true), true)).toMatchObject({
      ready: true,
      payments: [
        { method: 'QR_STATIC', amountNpr: 2000 },
        { method: 'CREDIT', amountNpr: 3500 },
      ],
    });
  });

  it('paying it all now is not credit', () => {
    expect(settle(5500, credit(5500), true)).toEqual({ ready: false, reason: 'credit_invalid' });
  });
});
