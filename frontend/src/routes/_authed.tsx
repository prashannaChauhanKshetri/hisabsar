import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';

import { RouteError } from '@/app/shell/RouteError';
import {
  forgetSession,
  rememberedSession,
  rememberSession,
} from '@/features/auth/remembered-session';
import { sessionQueryOptions } from '@/features/auth/session';
import { ApiError } from '@/lib/api-client';

/**
 * Login guard for every page except /login: the back office (`_app`) and the full-screen Sell route.
 * Loads the session before rendering, so nothing flashes for a logged-out visitor. The server checks
 * the session on every request anyway; this only decides which screen to show.
 */
export const Route = createFileRoute('/_authed')({
  beforeLoad: async ({ context: { queryClient }, location }) => {
    const options = sessionQueryOptions();
    const answeredAt = () => queryClient.getQueryState(options.queryKey)?.dataUpdatedAt ?? 0;

    // Billing never waits for the network: Sell opens from the login remembered on this device. It is
    // stored as never answered (0), so it is checked in the background, and before any other page.
    if (answeredAt() === 0 && location.pathname === '/sell') {
      const remembered = rememberedSession();
      if (remembered) {
        queryClient.setQueryData(options.queryKey, remembered, { updatedAt: 0 });
        return;
      }
    }

    try {
      // Use the session the server already confirmed, if there is one; otherwise ask once.
      const session = await queryClient.query({
        ...options,
        staleTime: answeredAt() === 0 ? 0 : 'static',
      });
      rememberSession(session, answeredAt());
    } catch (error) {
      if (error instanceof ApiError && error.code === 'not_authenticated') {
        forgetSession();
        // Come back to the same page after logging in (validated by safeRedirect on the way back).
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's API
        throw redirect({ to: '/login', search: { redirect: location.href } });
      }
      throw error;
    }
  },
  errorComponent: RouteError,
  component: Outlet,
});
