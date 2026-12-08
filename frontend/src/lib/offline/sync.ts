// Moving data between the device and the server: pull the catalog in, push saved bills out
// (plan §3, §8.4). The API calls are passed in, so this file stays free of HTTP and is tested with
// plain functions.

import type { SyncPull, SyncPullParams, SyncPushRequest, SyncPushResponse } from '@/api/model';

import { raiseCounter } from './bill-numbers';
import type { DeviceDb, OutboxBill, OutboxCustomer } from './db';

export type PullFn = (params: SyncPullParams) => Promise<SyncPull>;
export type PushFn = (body: SyncPushRequest) => Promise<SyncPushResponse>;

/** A runaway guard: ~8,000 variants (A11) take 16 pages. */
const MAX_PAGES = 200;
/** The server takes at most 50 bills per push. */
const PUSH_BATCH = 50;

/**
 * Bring the device's catalog up to date for this register. Each page is stored in one
 * transaction with its cursor, so an interrupted pull resumes where it stopped. A different
 * register (maybe another outlet) starts again from scratch.
 */
export async function pullCatalog(db: DeviceDb, pull: PullFn, registerId: string): Promise<void> {
  const state = await db.pullState();
  let cursor = state?.registerId === registerId ? state.cursor : '';
  if (cursor === '') await db.stock.clear(); // stock is per outlet: never mix two outlets

  for (let pages = 0; pages < MAX_PAGES; pages++) {
    const page = await pull({ register: registerId, ...(cursor ? { cursor } : {}) });
    await db.transaction(
      'rw',
      [
        db.categories,
        db.options,
        db.products,
        db.variants,
        db.stock,
        db.customers,
        db.counters,
        db.meta,
      ],
      async () => {
        await db.categories.bulkPut(page.categories);
        await db.options.bulkPut(page.options);
        await db.products.bulkPut(page.products);
        await db.variants.bulkPut(page.variants);
        await db.stock.bulkPut(page.stock);
        await db.customers.bulkPut(page.customers);
        for (const sequence of page.billSequences) {
          await raiseCounter(db, registerId, sequence.fiscalYearBs, sequence.lastSeq);
        }
        await db.meta.put({ key: 'shop', value: page.shop });
        await db.meta.put({
          key: 'pull',
          value: { registerId, cursor: page.cursor, pulledAt: new Date().toISOString() },
        });
      },
    );
    cursor = page.cursor;
    if (!page.hasMore) return;
  }
}

export interface PushOutcome {
  /** Confirmed by the server (saved now, or already there) and removed from the outbox. */
  sent: number;
  /** Refused by the server: kept, marked "needs attention". */
  refused: number;
  /** Bills or customers sent that change what a customer owes: worth pulling again soon. */
  customersChanged: boolean;
}

/**
 * Send waiting bills in the order they were made, 50 at a time. A bill leaves the outbox only once
 * the server has confirmed it; a refused one stays, with the server's reason, and so does one that
 * got a new number, until someone has seen it. A network failure throws, and the caller tries again
 * later: nothing is lost either way.
 */
export async function pushOutbox(db: DeviceDb, push: PushFn): Promise<PushOutcome> {
  const outcome: PushOutcome = { sent: 0, refused: 0, customersChanged: false };
  for (;;) {
    const waiting = await db.outbox.where('status').equals('pending').sortBy('createdAt');
    // New customers go with the first batch, ahead of the bills that may name them (2D).
    const newCustomers = await db.customerOutbox
      .where('status')
      .equals('pending')
      .sortBy('createdAt');
    const registerId = waiting[0]?.registerId ?? newCustomers[0]?.registerId;
    if (!registerId) return outcome;
    // One register per request; normally every bill on a device has the same one.
    const batch = waiting.filter((b) => b.registerId === registerId).slice(0, PUSH_BATCH);
    const customers = newCustomers.slice(0, PUSH_BATCH);
    const answer = await push({
      registerId,
      ...(customers.length ? { customers: customers.map((c) => c.customer) } : {}),
      sales: batch.map((b) => b.sale),
    });
    const { results } = answer;
    await keepCustomerAnswers(db, customers, answer.customers);
    if (customers.length || batch.some((b) => b.sale.customerId)) outcome.customersChanged = true;

    const byId = new Map<string, OutboxBill>(batch.map((b) => [b.clientUuid, b]));
    await db.transaction('rw', db.outbox, db.counters, async () => {
      for (const result of results) {
        const bill = byId.get(result.clientUuid);
        if (!bill) continue;
        if (result.status === 'refused') {
          await db.outbox.update(result.clientUuid, {
            status: 'refused',
            refusedCode: result.code ?? 'unknown',
          });
          outcome.refused++;
        } else if (result.billNo && result.billNo !== bill.sale.billNo) {
          await db.outbox.update(result.clientUuid, {
            status: 'renumbered',
            newBillNo: result.billNo,
          });
          // …-8384-000031: the next bill made here must not take this number again.
          const [fiscalYear = '', seq = ''] = result.billNo.split('-').slice(-2);
          await raiseCounter(db, bill.registerId, fiscalYear, Number(seq));
          outcome.sent++;
        } else {
          await db.outbox.delete(result.clientUuid);
          outcome.sent++;
        }
      }
    });
    // A bill the server did not answer for stays pending; stop rather than loop on it.
    if (results.length < batch.length || answer.customers.length < customers.length) {
      return outcome;
    }
  }
}

/**
 * The server's answer for each new customer. Saved: it leaves the outbox. Saved as someone the
 * shop already had (another counter added the same phone first): this device's copy becomes that
 * customer, and the bills that named the copy are found by the server all the same. Refused: kept,
 * with the reason.
 */
async function keepCustomerAnswers(
  db: DeviceDb,
  sent: OutboxCustomer[],
  answers: SyncPushResponse['customers'],
): Promise<void> {
  const byId = new Map(sent.map((c) => [c.id, c]));
  await db.transaction('rw', db.customerOutbox, db.customers, async () => {
    for (const answer of answers) {
      const mine = byId.get(answer.id);
      if (!mine) continue;
      if (answer.status === 'refused') {
        await db.customerOutbox.update(answer.id, {
          status: 'refused',
          refusedCode: answer.code ?? 'unknown',
        });
        continue;
      }
      await db.customerOutbox.delete(answer.id);
      const now = answer.customerId ?? answer.id;
      if (now !== answer.id) {
        const copy = await db.customers.get(answer.id);
        await db.customers.delete(answer.id);
        const known = await db.customers.get(now);
        if (!known && copy) {
          await db.customers.put({ ...copy, id: now, balanceNpr: answer.balanceNpr ?? 0 });
        }
      }
    }
  });
}
