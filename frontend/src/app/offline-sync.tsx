import { useEffect } from 'react';

import { syncPull, syncPush } from '@/api/hisabsar';
import { hasPermission, useSession } from '@/features/auth/session';
import { useDevice } from '@/lib/device';
import { deviceDb } from '@/lib/offline/db';
import { SyncEngine } from '@/lib/offline/engine';

/**
 * Keeps this device's catalog and outbox in step with the server (plan §8.4), for people who sell
 * on a device that has chosen its counter (Settings → This device). Renders nothing. The engine is
 * in lib with the API calls passed in; this is where they are wired to the generated client.
 */
export function OfflineSync() {
  const session = useSession();
  const registerId = useDevice((s) => s.register?.id ?? null);
  const canSell = hasPermission(session, 'sales.create');

  useEffect(() => {
    if (!canSell || !registerId) return;
    const engine = new SyncEngine({
      db: deviceDb,
      registerId,
      pull: (params) => syncPull(params),
      push: (body) => syncPush(body),
    });
    engine.start();
    return () => {
      engine.stop();
    };
  }, [canSell, registerId]);

  return null;
}
