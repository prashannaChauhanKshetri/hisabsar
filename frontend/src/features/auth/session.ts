import { useQuery } from '@tanstack/react-query';

import { getAuthMeQueryOptions } from '@/api/hisabsar';
import type { Session } from '@/api/model';

/** The session query, shared by the route guard (ensureQueryData) and components. */
export const sessionQueryOptions = getAuthMeQueryOptions;

/**
 * The logged-in session. Only use under the `_authed` routes: their guard has already loaded it,
 * so it is always defined there.
 */
export function useSession(): Session {
  const { data } = useQuery(sessionQueryOptions());
  if (!data) throw new Error('useSession() used outside an authenticated route');
  return data;
}

/**
 * Permission check (plan §10.1). The UI asks "may this user do X?", never "is this the owner?",
 * so adding Cashier and Manager later needs no UI changes (ADR 0007). The server enforces the same
 * rule on every endpoint; this only decides what to show.
 */
export function hasPermission(session: Session, code: string): boolean {
  return session.permissions.includes(code);
}
