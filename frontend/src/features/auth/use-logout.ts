import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { useAuthLogout, useAuthLogoutEverywhere } from '@/api/hisabsar';
import { deviceDb } from '@/lib/offline/db';
import { outboxCounts } from '@/lib/offline/outbox';

import { forgetSession } from './remembered-session';

/**
 * Log out, forget everything cached for this user, and go to the login screen. Not while bills wait
 * to be sent: nothing would send them until the next login (plan 1C §5).
 */
export function useLogout() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const router = useRouter();
  const logout = useAuthLogout();
  const everywhere = useAuthLogoutEverywhere();

  const leave = () => {
    forgetSession();
    queryClient.clear();
    void router.navigate({ to: '/login', replace: true });
  };

  /** True, with a message, when bills on this device are not sent yet. */
  const billsWaiting = async () => {
    const { pending } = await outboxCounts(deviceDb);
    if (pending > 0) {
      notifications.show({
        color: 'red',
        message: t('userMenu.billsWaiting', { count: pending }),
        withCloseButton: false,
        autoClose: 8000,
      });
    }
    return pending > 0;
  };

  const logOut = async () => {
    if (await billsWaiting()) return;
    // onSettled, not onSuccess: even if the server is unreachable, this device must forget the
    // session, so the next person at the counter sees nothing.
    logout.mutate(undefined, { onSettled: leave });
  };

  const logOutEverywhere = async () => {
    if (await billsWaiting()) return;
    // onSuccess only: if the server did not hear it, the other devices are still logged in, and
    // leaving would hide that. The error stays on screen instead.
    everywhere.mutate(undefined, { onSuccess: leave });
  };

  return {
    logOut: () => void logOut(),
    isPending: logout.isPending,
    logOutEverywhere: () => void logOutEverywhere(),
    everywhere: { isPending: everywhere.isPending, error: everywhere.error },
  };
}
