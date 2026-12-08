import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';

import { cashDay, cashPush, customersReceive, syncPull, syncPush } from '@/api/hisabsar';
import { forgetSession, serverAnswered } from '@/features/auth/remembered-session';
import { hasPermission, useSession } from '@/features/auth/session';
import { ApiError } from '@/lib/api-client';
import { useCashDayCache } from '@/lib/cash-day';
import { useDevice } from '@/lib/device';
import { deviceDb } from '@/lib/offline/db';
import { SyncEngine } from '@/lib/offline/engine';

/**
 * Keeps this device's catalog and outbox in step with the server (plan §8.4), for people who sell
 * on a device that has chosen its counter (Settings → This device). Renders nothing. The engine is
 * in lib with the API calls passed in; this is where they are wired to the generated client.
 *
 * It is also how an open Sell screen learns that its login has ended: then this device goes to the
 * login page. Bills waiting to be sent stay on it and go out after the next login.
 */
export function OfflineSync() {
  const session = useSession();
  const queryClient = useQueryClient();
  const router = useRouter();
  const registerId = useDevice((s) => s.register?.id ?? null);
  const canSell = hasPermission(session, 'sales.create');

  useEffect(() => {
    if (!canSell || !registerId) return;
    const ask = async <T,>(request: Promise<T>): Promise<T> => {
      try {
        const answer = await request;
        serverAnswered();
        return answer;
      } catch (error) {
        if (error instanceof ApiError && error.code === 'not_authenticated') {
          engine.stop();
          forgetSession();
          queryClient.clear();
          const { href } = router.state.location;
          void router.navigate({ to: '/login', search: { redirect: href }, replace: true });
        }
        throw error;
      }
    };
    const engine = new SyncEngine({
      db: deviceDb,
      registerId,
      pull: (params) => ask(syncPull(params)),
      push: (body) => ask(syncPush(body)),
      pushCash: (body) => ask(cashPush(body)),
      // A problem (e.g. more than is owed) is the server's answer; anything else is retried.
      receive: async (customerId, body) => {
        try {
          await ask(customersReceive(customerId, body));
          return { saved: true };
        } catch (error) {
          if (
            error instanceof ApiError &&
            error.status !== 401 &&
            error.status >= 400 &&
            error.status < 500
          ) {
            return { saved: false, code: error.code };
          }
          throw error;
        }
      },
      refreshDay: async () => {
        const { day } = await ask(cashDay({ registerId }));
        useCashDayCache.getState().remember(registerId, day);
      },
    });
    engine.start();
    return () => {
      engine.stop();
    };
  }, [canSell, registerId, queryClient, router]);

  return null;
}
