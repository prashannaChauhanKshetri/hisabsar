import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { useAuthLogout } from '@/api/hisabsar';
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

  const logOut = async () => {
    const { pending } = await outboxCounts(deviceDb);
    if (pending > 0) {
      notifications.show({
        color: 'red',
        message: t('userMenu.billsWaiting', { count: pending }),
        withCloseButton: false,
        autoClose: 8000,
      });
      return;
    }
    logout.mutate(undefined, {
      // onSettled, not onSuccess: even if the server is unreachable, this device must forget the
      // session, so the next person at the counter sees nothing.
      onSettled: () => {
        forgetSession();
        queryClient.clear();
        void router.navigate({ to: '/login', replace: true });
      },
    });
  };

  return { logOut: () => void logOut(), isPending: logout.isPending };
}
