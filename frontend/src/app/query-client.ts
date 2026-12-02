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
        retry: (failureCount, error) => {
          const clientError =
            error instanceof ApiError && error.status >= 400 && error.status < 500;
          return !clientError && failureCount < 2;
        },
      },
      mutations: { retry: false },
    },
  });
}
