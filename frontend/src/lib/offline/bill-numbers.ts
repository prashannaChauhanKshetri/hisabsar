// Bill numbers made on the device, so billing never waits for the server (plan §8.2):
// {PREFIX}-{REGISTER}-{FY}-{SEQ:06d}, e.g. FEM-R1-8384-000125, per register, from 1 each Shrawan.

import type { DeviceDb } from './db';

export function billNumber(
  prefix: string,
  registerCode: string,
  fiscalYearBs: string,
  seq: number,
) {
  return `${prefix}-${registerCode}-${fiscalYearBs}-${String(seq).padStart(6, '0')}`;
}

const keyOf = (registerId: string, fiscalYearBs: string) => `${registerId}:${fiscalYearBs}`;

/**
 * Take the next number for this register and fiscal year. Call inside a read-write transaction on
 * `counters` (with the outbox), so a number is used exactly when its bill is saved.
 */
export async function takeNextSeq(
  db: DeviceDb,
  registerId: string,
  fiscalYearBs: string,
): Promise<number> {
  const key = keyOf(registerId, fiscalYearBs);
  const seq = ((await db.counters.get(key))?.lastSeq ?? 0) + 1;
  await db.counters.put({ key, registerId, fiscalYearBs, lastSeq: seq });
  return seq;
}

/**
 * The server's highest number for this register (from a pull). The device keeps whichever is
 * higher, so a wiped or replaced device never reuses a number the server has already seen.
 */
export async function raiseCounter(
  db: DeviceDb,
  registerId: string,
  fiscalYearBs: string,
  lastSeq: number,
): Promise<void> {
  const key = keyOf(registerId, fiscalYearBs);
  const current = (await db.counters.get(key))?.lastSeq ?? 0;
  if (lastSeq > current) await db.counters.put({ key, registerId, fiscalYearBs, lastSeq });
}
