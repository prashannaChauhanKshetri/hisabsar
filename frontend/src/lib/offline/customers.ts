// Customers at the counter (2D), with or without the network: found on this device by name or
// phone, added here when new, and what each owes as this counter knows it.

import type { SyncCustomer } from '@/api/model';

import { phoneDigits } from '../phone';
import type { DeviceDb } from './db';
import { outboxChanged } from './events';

/** At most this many matches are shown while typing. */
export const MATCHES = 20;

export class PhoneError extends Error {
  constructor() {
    super('Not a phone number');
    this.name = 'PhoneError';
  }
}

/**
 * Add a customer at the counter. The device chooses the id and keeps the customer in its outbox,
 * so a bill can name them at once; the server learns of them with the next push. A phone already
 * on this device gives that customer back instead of a second one.
 */
export async function addCustomer(
  db: DeviceDb,
  input: { registerId: string; name: string; phone: string },
): Promise<SyncCustomer> {
  const phone = phoneDigits(input.phone);
  if (!phone) throw new PhoneError();
  const name = input.name.trim();
  const customer = await db.transaction('rw', db.customers, db.customerOutbox, async () => {
    const known = await db.customers.where('phone').equals(phone).first();
    if (known) return known;
    const made: SyncCustomer = {
      id: crypto.randomUUID(),
      name,
      phone,
      balanceNpr: 0,
      isActive: true,
    };
    await db.customers.add(made);
    await db.customerOutbox.add({
      id: made.id,
      registerId: input.registerId,
      customer: { id: made.id, name, phone },
      status: 'pending',
      refusedCode: null,
      createdAt: new Date().toISOString(),
    });
    return made;
  });
  outboxChanged();
  return customer;
}

/** Customers whose name or phone has what was typed, those who owe most first. */
export async function findCustomers(db: DeviceDb, typed: string): Promise<SyncCustomer[]> {
  const words = typed.trim().toLowerCase();
  if (!words) return [];
  const digits = words.replace(/\D/g, '');
  const found = await db.customers
    .filter(
      (c) =>
        c.isActive &&
        (c.name.toLowerCase().includes(words) || (digits !== '' && c.phone.includes(digits))),
    )
    .toArray();
  return found
    .sort((a, b) => b.balanceNpr - a.balanceNpr || a.name.localeCompare(b.name))
    .slice(0, MATCHES);
}

/**
 * What a customer owes as this counter knows it: the server's figure from the last pull, plus the
 * credit on bills made here and not sent yet, less payments received here and not sent yet (as
 * stock is shown, plan §3). `serverNpr`, when the server was just asked, replaces the pulled figure,
 * which can be a few seconds behind.
 */
export async function owedHere(
  db: DeviceDb,
  customerId: string,
  serverNpr?: number,
): Promise<number> {
  const customer = await db.customers.get(customerId);
  let owed = serverNpr ?? customer?.balanceNpr ?? 0;
  await db.outbox.each((bill) => {
    if (bill.status !== 'pending' || bill.sale.customerId !== customerId) return;
    for (const payment of bill.sale.payments) {
      if (payment.method === 'CREDIT') owed += payment.amountNpr;
    }
  });
  await db.paymentOutbox
    .where('status')
    .equals('pending')
    .each((payment) => {
      if (payment.customerId === customerId) owed -= payment.amountNpr;
    });
  return owed;
}
