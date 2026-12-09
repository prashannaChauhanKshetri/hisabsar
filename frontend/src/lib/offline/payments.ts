// Credit paid back at the counter (2D): saved on the device first, then sent one by one to the
// customer's payments. Sending one again is safe (its clientUuid), so a lost answer costs nothing.

import type { CustomerPaymentInRequest } from '@/api/model';

import type { DeviceDb, OutboxPayment } from './db';
import { outboxChanged } from './events';

/** The server took it, or said why not (a problem code). A network failure throws instead. */
export type ReceiveAnswer = { saved: true } | { saved: false; code: string };
export type ReceiveFn = (
  customerId: string,
  body: CustomerPaymentInRequest,
) => Promise<ReceiveAnswer>;

export interface NewPayment {
  customerId: string;
  registerId: string;
  amountNpr: number;
  method: 'CASH' | 'QR';
  note?: string;
}

export async function savePayment(db: DeviceDb, input: NewPayment): Promise<OutboxPayment> {
  const now = new Date().toISOString();
  const row: OutboxPayment = {
    clientUuid: crypto.randomUUID(),
    customerId: input.customerId,
    registerId: input.registerId,
    amountNpr: input.amountNpr,
    method: input.method,
    receivedAt: now,
    note: (input.note ?? '').trim(),
    status: 'pending',
    refusedCode: null,
    createdAt: now,
  };
  await db.paymentOutbox.add(row);
  outboxChanged();
  return row;
}

/**
 * Send waiting payments, oldest first. Called after the bills: a payment for credit given on a bill
 * made offline must reach the server after that bill. Returns how many were sent or refused.
 */
export async function pushPayments(db: DeviceDb, receive: ReceiveFn): Promise<number> {
  const waiting = await db.paymentOutbox.where('status').equals('pending').sortBy('createdAt');
  for (const payment of waiting) {
    const answer = await receive(payment.customerId, {
      clientUuid: payment.clientUuid,
      amountNpr: payment.amountNpr,
      method: payment.method,
      registerId: payment.registerId,
      receivedAt: payment.receivedAt,
      note: payment.note,
    });
    if (answer.saved) await db.paymentOutbox.delete(payment.clientUuid);
    else
      await db.paymentOutbox.update(payment.clientUuid, {
        status: 'refused',
        refusedCode: answer.code,
      });
  }
  return waiting.length;
}

/** A refused payment someone has seen (and perhaps entered again). */
export async function dismissPayment(db: DeviceDb, clientUuid: string): Promise<void> {
  await db.paymentOutbox.delete(clientUuid);
  outboxChanged();
}
