import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';

import { useAuthLogout } from '@/api/hisabsar';

/** Log out, forget everything cached for this user, and go to the login screen. */
export function useLogout() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const logout = useAuthLogout();

  const logOut = () => {
    logout.mutate(undefined, {
      // onSettled, not onSuccess: even if the server is unreachable, this device must forget the
      // session, so the next person at the counter sees nothing.
      onSettled: () => {
        queryClient.clear();
        void router.navigate({ to: '/login', replace: true });
      },
    });
  };

  return { logOut, isPending: logout.isPending };
}
