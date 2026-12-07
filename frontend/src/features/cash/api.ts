import { useInfiniteQuery } from '@tanstack/react-query';

import { cashDays, getCashDaysQueryKey } from '@/api/hisabsar';
import { cursorOf } from '@/lib/cursor';

/** The counter's earlier days page by page ("Load more"), the last one closed first. */
export function useDayPages(registerId: string) {
  return useInfiniteQuery({
    queryKey: [...getCashDaysQueryKey({ registerId, limit: 20 }), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      cashDays({ registerId, limit: 20, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => cursorOf(last.next),
  });
}
