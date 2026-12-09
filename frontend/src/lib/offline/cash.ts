// Cash steps taken at the counter (1E, C2): opening the day, cash in, cash out and expenses. Saved
// on the device first, like bills, and sent by the sync engine after them.

import type {
  CashPushRequest,
  CashPushResponse,
  CashStepInRequest,
  CashStepKind,
  WhatForEnum,
} from '@/api/model';

import type { DeviceDb, OutboxCashStep } from './db';
import { outboxChanged } from './events';

export type CashPushFn = (body: CashPushRequest) => Promise<CashPushResponse>;

/** The server takes at most 200 steps per push. */
const PUSH_BATCH = 200;

export interface NewCashStep {
  registerId: string;
  kind: CashStepKind;
  /** The day's id. Leave out to open a new day: its id is the step's own. */
  dayUuid?: string;
  amountNpr: number;
  note?: string;
  /** What an expense was for (2F); empty: not grouped. */
  whatFor?: WhatForEnum | '';
  at?: Date;
}

/** Keep a step on the device, and wake the sync engine. Returns the step's id. */
export async function saveCashStep(db: DeviceDb, input: NewCashStep): Promise<OutboxCashStep> {
  const clientUuid = crypto.randomUUID();
  const at = input.at ?? new Date();
  const step: CashStepInRequest = {
    clientUuid,
    kind: input.kind,
    dayUuid: input.dayUuid ?? clientUuid,
    amountNpr: input.amountNpr,
    note: input.note?.trim() ?? '',
    whatFor: input.whatFor ?? '',
    at: at.toISOString(),
  };
  const row: OutboxCashStep = {
    clientUuid,
    registerId: input.registerId,
    step,
    status: 'pending',
    refusedCode: null,
    createdAt: at.toISOString(),
  };
  await db.cashOutbox.add(row);
  outboxChanged();
  return row;
}

/**
 * Send waiting steps in the order they were taken. A step leaves the device once the server has
 * it; a refused one stays, with the reason, until someone removes it. A network failure throws.
 */
export async function pushCash(db: DeviceDb, push: CashPushFn): Promise<void> {
  for (;;) {
    const waiting = await db.cashOutbox.where('status').equals('pending').sortBy('createdAt');
    const first = waiting[0];
    if (!first) return;
    const batch = waiting.filter((s) => s.registerId === first.registerId).slice(0, PUSH_BATCH);
    const { results } = await push({
      registerId: first.registerId,
      steps: batch.map((s) => s.step),
    });
    await db.transaction('rw', db.cashOutbox, async () => {
      for (const result of results) {
        if (result.status === 'refused') {
          await db.cashOutbox.update(result.clientUuid, {
            status: 'refused',
            refusedCode: result.code ?? 'unknown',
          });
        } else {
          await db.cashOutbox.delete(result.clientUuid);
        }
      }
    });
    if (results.length < batch.length) return;
  }
}

/** Put away a refused step: the server never took it, so nothing is lost. */
export async function dismissCashStep(db: DeviceDb, clientUuid: string): Promise<void> {
  await db.cashOutbox
    .where('clientUuid')
    .equals(clientUuid)
    .and((s) => s.status === 'refused')
    .delete();
}
