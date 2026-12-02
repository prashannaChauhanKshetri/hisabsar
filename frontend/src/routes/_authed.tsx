import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';

import { RouteError } from '@/app/shell/RouteError';
import { sessionQueryOptions } from '@/features/auth/session';
import { ApiError } from '@/lib/api-client';

/**
 * Login guard for every page except /login: the back office (`_app`) and the full-screen Sell route.
 * Loads the session before rendering, so nothing flashes for a logged-out visitor. The server checks
 * the session on every request anyway; this only decides which screen to show.
 */
export const Route = createFileRoute('/_authed')({
  beforeLoad: async ({ context, location }) => {
    try {
      // Use the cached session if there is one; otherwise ask the server once.
      await context.queryClient.query({ ...sessionQueryOptions(), staleTime: 'static' });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'not_authenticated') {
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
