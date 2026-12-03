// What the sync badge shows: the browser's online flag, plus the outbox counts that the sync
// engine (lib/offline/engine.ts) reports as bills queue up and sync (plan §8.4).

import { create } from 'zustand';

interface SyncState {
  /** Bills saved on this device and not yet confirmed by the server (refused ones included). */
  pending: number;
  /** Pushes keep failing and are being retried, or the server refused a bill. */
  failed: boolean;
  setPending: (pending: number) => void;
  setFailed: (failed: boolean) => void;
}

export const useSyncState = create<SyncState>()((set) => ({
  pending: 0,
  failed: false,
  setPending: (pending) => {
    set({ pending });
  },
  setFailed: (failed) => {
    set({ failed });
  },
}));

export type SyncStatus = 'online' | 'offline' | 'syncing' | 'failed';

/** One status, in priority order: offline beats failed beats syncing beats online. */
export function syncStatusOf(online: boolean, pending: number, failed: boolean): SyncStatus {
  if (!online) return 'offline';
  if (failed) return 'failed';
  return pending > 0 ? 'syncing' : 'online';
}
