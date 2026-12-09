import { describe, expect, it } from 'vitest';

import type { CashDay } from '@/api/model';
import type { OutboxCashStep, OutboxPayment } from '@/lib/offline/db';

import { dayView } from './day';

function step(kind: string, amountNpr: number, dayUuid = 'd1', status = 'pending'): OutboxCashStep {
  const clientUuid = kind === 'OPEN' ? dayUuid : crypto.randomUUID();
  return {
    clientUuid,
    registerId: 'r1',
    status: status as OutboxCashStep['status'],
    refusedCode: null,
    createdAt: '2026-12-07T04:00:00Z',
    step: {
      clientUuid,
      kind: kind as 'OPEN',
      dayUuid,
      amountNpr,
      note: 'x',
      at: '2026-12-07T04:00:00Z',
    },
  };
}

const SERVER: CashDay = {
  id: 's1',
  clientUuid: 'd1',
  registerCode: 'R1',
  status: 'OPEN',
  closing: null,
  openedAt: '2026-12-07T04:00:00Z',
  openedBy: 'Sunita Thapa',
  movements: [],
  summary: {
    floatNpr: 2000,
    cashSalesNpr: 2450,
    qrSalesNpr: 0,
    cashRefundsNpr: 0,
    qrRefundsNpr: 0,
    cashInNpr: 0,
    cashOutNpr: 0,
    expensesNpr: 0,
    creditSalesNpr: 0,
    creditReceivedCashNpr: 0,
    creditReceivedQrNpr: 0,
    expectedCashNpr: 4450,
    qrNpr: 0,
    bills: 1,
    lateBills: 0,
  },
};

describe('the day on this device', () => {
  it('is closed until a day is opened, here or on the server', () => {
    expect(dayView(null, [])).toBeNull();
    expect(dayView(null, [step('OPEN', 500, 'd1', 'refused')])).toBeNull();
  });

  it('opened offline: the float, and no bills counted yet', () => {
    const day = dayView(null, [step('OPEN', 500), step('EXPENSE', 60)]);
    expect(day).toMatchObject({ dayUuid: 'd1', openedOffline: true });
    expect(day?.summary).toMatchObject({ floatNpr: 500, expensesNpr: 60, expectedCashNpr: 440 });
  });

  it('adds steps not sent yet to what the server knows', () => {
    const day = dayView(SERVER, [
      step('CASH_IN', 1000),
      step('CASH_OUT', 300),
      step('EXPENSE', 5, 'other'),
    ]);
    expect(day?.summary).toMatchObject({ cashInNpr: 1000, cashOutNpr: 300, expectedCashNpr: 5150 });
    expect(day?.pending).toHaveLength(2);
  });

  it('does not count a step twice once the server has it, while the device still lists it', () => {
    const sent = step('CASH_IN', 500);
    const server: CashDay = {
      ...SERVER,
      summary: { ...SERVER.summary, cashInNpr: 500, expectedCashNpr: 4950 },
      movements: [
        {
          id: 'm1',
          clientUuid: sent.clientUuid,
          kind: 'CASH_IN',
          amountNpr: 500,
          note: 'x',
          occurredAt: sent.step.at,
          whatFor: '',
          by: 'Sunita Thapa',
        },
      ],
    };
    const day = dayView(server, [sent]);
    expect(day?.pending).toEqual([]);
    expect(day?.summary).toMatchObject({ cashInNpr: 500, expectedCashNpr: 4950 });
  });

  it('counts credit paid back here and not sent yet: cash in the drawer, QR in the check', () => {
    const payment = (method: 'CASH' | 'QR', amountNpr: number, status = 'pending') =>
      ({
        clientUuid: crypto.randomUUID(),
        customerId: 'c1',
        registerId: 'r1',
        amountNpr,
        method,
        receivedAt: '2026-12-07T05:00:00Z',
        note: '',
        status,
        refusedCode: null,
        createdAt: '2026-12-07T05:00:00Z',
      }) as OutboxPayment;
    const view = dayView(
      SERVER,
      [],
      [payment('CASH', 1500), payment('QR', 300), payment('CASH', 9000, 'refused')],
    );
    expect(view?.summary).toMatchObject({
      creditReceivedCashNpr: 1500,
      creditReceivedQrNpr: 300,
      expectedCashNpr: 4450 + 1500,
      qrNpr: 300,
    });
    expect(view?.payments).toHaveLength(2);
  });
});
