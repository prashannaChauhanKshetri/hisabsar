// Who was logged in on this device, so Sell opens with no internet (plan 1C.6). The server still checks
// the real login on every request; this only decides whether the counter may open without it.

import { useInterval } from '@mantine/hooks';
import { useState } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { Session } from '@/api/model';
import { forgetFilters } from '@/lib/remembered-filters';

/** How long a device may sell after its last contact with the server (owner's decision, 2026-12-04). */
export const OFFLINE_LIMIT_MS = 12 * 60 * 60 * 1000;

interface RememberedSession {
  session: Session | null;
  /** When the server last answered this device as a logged-in user (ms). */
  contactAt: number;
}

const useRemembered = create<RememberedSession>()(
  persist((): RememberedSession => ({ session: null, contactAt: 0 }), {
    name: 'hs-session',
    version: 1,
  }),
);

export function rememberSession(session: Session, contactAt: number): void {
  useRemembered.setState((s) => ({ session, contactAt: Math.max(s.contactAt, contactAt) }));
}

/** The server just answered this device: the 12 hours start again. */
export function serverAnswered(): void {
  useRemembered.setState({ contactAt: Date.now() });
}

export function forgetSession(): void {
  useRemembered.setState({ session: null, contactAt: 0 });
  forgetFilters();
}

/** The remembered login, or null when there is none or it is too old to sell on. */
export function rememberedSession(): Session | null {
  const { session, contactAt } = useRemembered.getState();
  return Date.now() - contactAt < OFFLINE_LIMIT_MS ? session : null;
}

/** True once the device has gone too long without the server, also while the page stays open. */
export function useOfflineTooLong(): boolean {
  const contactAt = useRemembered((s) => s.contactAt);
  const [now, setNow] = useState(() => Date.now());
  useInterval(
    () => {
      setNow(Date.now());
    },
    60_000,
    { autoInvoke: true },
  );
  return now - contactAt >= OFFLINE_LIMIT_MS;
}
