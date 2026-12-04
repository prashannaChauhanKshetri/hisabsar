// What the sync badge shows: the browser's online flag, plus the outbox counts that the sync
// engine (lib/offline/engine.ts) reports as bills queue up and sync (plan §8.4).

import { create } from 'zustand';

interface SyncState {
  /** Bills saved on this device and not yet sent. */
  pending: number;
  /** Bills someone must look at: refused by the server, or given a new number. */
  attention: number;
  /** Pushes keep failing and are being retried. */
  failed: boolean;
}

export const useSyncState = create<SyncState>()(() => ({
  pending: 0,
  attention: 0,
  failed: false,
}));

export type SyncStatus = 'online' | 'offline' | 'syncing' | 'failed' | 'attention';

/** One status, most important first: offline explains everything else, so it wins. */
export function syncStatusOf(
  online: boolean,
  { pending, attention, failed }: SyncState,
): SyncStatus {
  if (!online) return 'offline';
  if (attention > 0) return 'attention';
  if (failed) return 'failed';
  return pending > 0 ? 'syncing' : 'online';
}
