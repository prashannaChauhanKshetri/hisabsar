import { useInfiniteQuery } from '@tanstack/react-query';

import { getSalesListQueryKey, salesList } from '@/api/hisabsar';
import type { SalesListParams } from '@/api/model';
import { cursorOf } from '@/lib/cursor';

/** Bills page by page ("Load more"), newest first. */
export function useBillPages(params: Omit<SalesListParams, 'cursor'>) {
  return useInfiniteQuery({
    queryKey: [...getSalesListQueryKey(params), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      salesList({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => cursorOf(last.next),
    // Coming from Sell, the bill just made must be here.
    refetchOnMount: 'always',
  });
}
