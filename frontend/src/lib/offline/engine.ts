// The loops that keep a counter device in step with the server (plan §3, §8.4):
// - push saved bills right after a sale, and retry with growing waits while the network fails;
// - pull the catalog every minute and whenever the network comes back;
// - keep the sync badge's counts current.
// Billing never waits on any of this: bills are already saved on the device.

import { useSyncState } from '../sync-status';
import { type CashPushFn, pushCash } from './cash';
import type { DeviceDb } from './db';
import { onOutboxChange } from './events';
import { outboxCounts } from './outbox';
import { pushPayments, type ReceiveFn } from './payments';
import { pullCatalog, pushOutbox, type PullFn, type PushFn } from './sync';

export const PULL_EVERY_MS = 60_000;
const FIRST_RETRY_MS = 2_000;
const MAX_RETRY_MS = 5 * 60_000;

/** Wait before retry number `failures` (1, 2, …): 2 s, 4 s, 8 s … up to 5 minutes. */
export function retryDelay(failures: number): number {
  return Math.min(FIRST_RETRY_MS * 2 ** Math.max(failures - 1, 0), MAX_RETRY_MS);
}

export interface SyncEngineDeps {
  db: DeviceDb;
  pull: PullFn;
  push: PushFn;
  registerId: string;
  pushCash: CashPushFn;
  /** Credit paid back at this counter (2D). */
  receive: ReceiveFn;
  /** After each pull: learn whether the counter's day is open (for Sell's reminder). */
  refreshDay?: () => Promise<void>;
  isOnline?: () => boolean;
}

export class SyncEngine {
  private readonly deps: Required<SyncEngineDeps>;
  private running = false;
  private pushing = false;
  private pushAgain = false;
  private failures = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private pullTimer: ReturnType<typeof setInterval> | undefined;
  private unsubscribe: (() => void) | undefined;

  constructor(deps: SyncEngineDeps) {
    this.deps = { isOnline: () => navigator.onLine, refreshDay: () => Promise.resolve(), ...deps };
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    window.addEventListener('online', this.wake);
    window.addEventListener('offline', this.onOffline);
    this.unsubscribe = onOutboxChange(() => void this.pushNow());
    this.pullTimer = setInterval(() => void this.pullNow(), PULL_EVERY_MS);
    this.wake();
  }

  stop(): void {
    this.running = false;
    window.removeEventListener('online', this.wake);
    window.removeEventListener('offline', this.onOffline);
    this.unsubscribe?.();
    clearTimeout(this.retryTimer);
    clearInterval(this.pullTimer);
  }

  private readonly onOffline = (): void => {
    void this.report();
  };

  /** Bills and cash first (they matter most), then the catalog. */
  private readonly wake = (): void => {
    this.failures = 0;
    void this.pushNow().then(() => this.pullNow());
  };

  async pushNow(): Promise<void> {
    if (!this.running) return;
    if (this.pushing) {
      this.pushAgain = true; // a bill arrived mid-push: send it right after
      return;
    }
    clearTimeout(this.retryTimer);
    this.pushing = true;
    try {
      if (this.deps.isOnline()) {
        const outcome = await pushOutbox(this.deps.db, this.deps.push);
        // After the bills: a day's cash steps follow the bills taken in it.
        await pushCash(this.deps.db, this.deps.pushCash);
        this.failures = 0;
        // After the bills that gave the credit: payments of it.
        const payments = await pushPayments(this.deps.db, this.deps.receive);
        // What a customer owes changed on the server: bring the counter's figure up to date.
        if (outcome.customersChanged || payments > 0) void this.pullNow();
      }
    } catch {
      this.failures++;
      // If the engine stops meanwhile, the retry finds it stopped and does nothing.
      this.retryTimer = setTimeout(() => void this.pushNow(), retryDelay(this.failures));
    } finally {
      this.pushing = false;
      await this.report();
    }
    if (this.pushAgain) {
      this.pushAgain = false;
      await this.pushNow();
    }
  }

  async pullNow(): Promise<void> {
    if (!this.running || !this.deps.isOnline()) return;
    try {
      await pullCatalog(this.deps.db, this.deps.pull, this.deps.registerId);
      await this.deps.refreshDay();
    } catch {
      // The device keeps selling from what it has; the next minute tries again.
    }
  }

  /** Bills waiting, bills to look at, and "failed" while a push keeps failing. */
  private readonly report = async (): Promise<void> => {
    const { pending, attention } = await outboxCounts(this.deps.db);
    const failed = this.failures > 0 && this.deps.isOnline();
    useSyncState.setState({ pending, attention, failed });
  };
}
