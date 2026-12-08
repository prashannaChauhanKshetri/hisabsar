import type { SyncPushRequest, SyncPushResponse } from '@/api/model';

import { addCustomer, findCustomers, owedHere, PhoneError } from './customers';
import { DeviceDb } from './db';
import { type NewSale, saveSale } from './outbox';
import { pushPayments, type ReceiveFn, savePayment } from './payments';
import { pushOutbox } from './sync';

const DEC_2026 = new Date('2026-12-03T10:00:00+05:45');

function onCredit(customerId: string | null, creditNpr = 2000, cashNpr = 1000): NewSale {
  return {
    registerId: 'r1',
    registerCode: 'R1',
    billPrefix: 'FEM',
    vatMode: 'none',
    vatRateBp: 1300,
    billDiscount: null,
    lines: [{ variantId: 'v-m', qty: 1, unitPriceNpr: creditNpr + cashNpr, discount: null }],
    payments: [
      ...(cashNpr ? [{ method: 'CASH' as const, amountNpr: cashNpr, tenderedNpr: cashNpr }] : []),
      { method: 'CREDIT' as const, amountNpr: creditNpr },
    ],
    billedAt: DEC_2026,
    customerId,
  };
}

let db: DeviceDb;
beforeEach(() => {
  db = new DeviceDb(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

describe('customers at the counter', () => {
  it('adds a customer offline, by phone digits, once per phone', async () => {
    const maya = await addCustomer(db, {
      registerId: 'r1',
      name: ' Maya Gurung ',
      phone: '+977 981-1111111',
    });
    expect(maya).toMatchObject({ name: 'Maya Gurung', phone: '9811111111', balanceNpr: 0 });
    const again = await addCustomer(db, { registerId: 'r1', name: 'Maya', phone: '9811111111' });
    expect(again.id).toBe(maya.id);
    expect(await db.customerOutbox.count()).toBe(1);
    await expect(addCustomer(db, { registerId: 'r1', name: 'X', phone: '123' })).rejects.toThrow(
      PhoneError,
    );
  });

  it('finds customers by part of the name or the phone, those who owe most first', async () => {
    await db.customers.bulkPut([
      { id: 'a', name: 'Sita Sharma', phone: '9858021234', balanceNpr: 500, isActive: true },
      { id: 'b', name: 'Sita Thapa', phone: '9812345678', balanceNpr: 3000, isActive: true },
      { id: 'c', name: 'Sita Old', phone: '9800000000', balanceNpr: 9000, isActive: false },
    ]);
    expect((await findCustomers(db, 'sita')).map((c) => c.id)).toEqual(['b', 'a']);
    expect((await findCustomers(db, '985-802')).map((c) => c.id)).toEqual(['a']);
    expect(await findCustomers(db, '  ')).toEqual([]);
  });

  it('owes what the server said plus the credit on bills not sent yet', async () => {
    await db.customers.put({
      id: 'a',
      name: 'Sita',
      phone: '9858021234',
      balanceNpr: 500,
      isActive: true,
    });
    await saveSale(db, onCredit('a', 2000));
    await saveSale(db, onCredit('b', 700));
    expect(await owedHere(db, 'a')).toBe(2500);
  });

  it('never saves credit without a customer', async () => {
    await expect(saveSale(db, onCredit(null))).rejects.toThrow('Credit needs a named customer');
  });
});

describe('sending new customers', () => {
  it('sends them ahead of the bills; a known phone becomes that customer here too', async () => {
    const maya = await addCustomer(db, { registerId: 'r1', name: 'Maya', phone: '9811111111' });
    const sita = await addCustomer(db, { registerId: 'r1', name: 'Sita', phone: '9858021234' });
    await saveSale(db, onCredit(sita.id));
    const sent: SyncPushRequest[] = [];
    const push = (body: SyncPushRequest): Promise<SyncPushResponse> => {
      sent.push(body);
      return Promise.resolve({
        customers: [
          { id: maya.id, status: 'saved', customerId: maya.id, balanceNpr: 0, code: null },
          {
            id: sita.id,
            status: 'saved',
            customerId: 'sita-on-server',
            balanceNpr: 4450,
            code: null,
          },
        ],
        results: body.sales.map((s) => ({ clientUuid: s.clientUuid, status: 'saved', code: null })),
      });
    };

    expect(await pushOutbox(db, push)).toEqual({ sent: 1, refused: 0, customersChanged: true });
    expect(sent[0]?.customers?.map((c) => c.name)).toEqual(['Maya', 'Sita']);
    expect(sent[0]?.sales[0]?.customerId).toBe(sita.id);
    expect(await db.customerOutbox.count()).toBe(0);
    expect(await db.customers.get(sita.id)).toBeUndefined();
    expect(await db.customers.get('sita-on-server')).toMatchObject({
      name: 'Sita',
      balanceNpr: 4450,
    });
  });

  it('keeps a refused customer, with the reason, and sends nothing twice', async () => {
    const maya = await addCustomer(db, { registerId: 'r1', name: 'Maya', phone: '9811111111' });
    let pushes = 0;
    const push = (): Promise<SyncPushResponse> => {
      pushes++;
      return Promise.resolve({
        customers: [{ id: maya.id, status: 'refused', code: 'customer_not_allowed' }],
        results: [],
      });
    };
    await pushOutbox(db, push);
    await pushOutbox(db, push);
    expect(pushes).toBe(1);
    expect(await db.customerOutbox.get(maya.id)).toMatchObject({
      status: 'refused',
      refusedCode: 'customer_not_allowed',
    });
  });
});

describe('credit paid back at the counter', () => {
  it('comes off what is owed here at once, and leaves once the server has it', async () => {
    await db.customers.put({
      id: 'a',
      name: 'Sita',
      phone: '9858021234',
      balanceNpr: 3000,
      isActive: true,
    });
    await savePayment(db, { customerId: 'a', registerId: 'r1', amountNpr: 1000, method: 'CASH' });
    expect(await owedHere(db, 'a')).toBe(2000);

    const sent: string[] = [];
    const receive: ReceiveFn = (customerId, body) => {
      sent.push(`${customerId} ${body.method} ${String(body.amountNpr)} ${body.registerId ?? ''}`);
      return Promise.resolve({ saved: true });
    };
    expect(await pushPayments(db, receive)).toBe(1);
    expect(sent).toEqual(['a CASH 1000 r1']);
    expect(await db.paymentOutbox.count()).toBe(0);
  });

  it('keeps a refused payment with the reason; a network failure leaves it waiting', async () => {
    const first = await savePayment(db, {
      customerId: 'a',
      registerId: 'r1',
      amountNpr: 9000,
      method: 'QR',
    });
    await pushPayments(db, () => Promise.resolve({ saved: false, code: 'more_than_owed' }));
    expect(await db.paymentOutbox.get(first.clientUuid)).toMatchObject({
      status: 'refused',
      refusedCode: 'more_than_owed',
    });
    const second = await savePayment(db, {
      customerId: 'a',
      registerId: 'r1',
      amountNpr: 100,
      method: 'CASH',
    });
    await expect(pushPayments(db, () => Promise.reject(new Error('offline')))).rejects.toThrow();
    expect(await db.paymentOutbox.get(second.clientUuid)).toMatchObject({ status: 'pending' });
  });
});
