import { QueryClient } from '@tanstack/react-query';

import { ApiError } from '@/lib/api-client';

/**
 * Server-state cache. Retries only failures that can heal by themselves (network errors, 5xx).
 * A 4xx (not logged in, validation, locked) will not change on retry, so it surfaces at once.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // With no network, fail and say so. The default waits for it, so pages would load forever.
        networkMode: 'always',
        refetchOnReconnect: true,
        retry: (failureCount, error) => {
          const clientError =
            error instanceof ApiError && error.status >= 400 && error.status < 500;
          return !clientError && failureCount < 2;
        },
      },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
}

// Every request goes through apiFetch, which throws only ApiError (aborts are not reported as
// errors by TanStack Query). Registering it types `error.code` for every query, including the
// hand-written ones (e.g. infinite lists), not only Orval's generated hooks.
declare module '@tanstack/react-query' {
  interface Register {
    defaultError: ApiError;
  }
}
