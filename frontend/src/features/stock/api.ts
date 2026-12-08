// Stock data hooks on top of the generated client (src/api, never edited).

import {
  keepPreviousData,
  type QueryClient,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';

import { getStockCountsListQueryKey, stockCountsList, stockList } from '@/api/hisabsar';
import type { StockItem, StockListParams } from '@/api/model';
import { cursorOf } from '@/lib/cursor';

export const PAGE_SIZE = 50;

/** Stock page by page ("Load more"), in design, colour and size order. */
export function useStockPages(params: Omit<StockListParams, 'offset' | 'limit'>) {
  return useInfiniteQuery({
    queryKey: ['/stock', params, 'pages'],
    queryFn: ({ pageParam, signal }) =>
      stockList({ ...params, offset: pageParam, limit: PAGE_SIZE }, { signal }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, page) => n + page.results.length, 0);
      return last.next ? loaded : undefined;
    },
    // Typing a search keeps the last list on screen (dimmed) instead of a flash of skeletons.
    placeholderData: keepPreviousData,
  });
}

/**
 * Every item of the shop, for counting: a scanned tag is found on the device at once (the camera
 * needs an answer straight away), and a dropped connection does not stop the count.
 */
export function useCountCatalog() {
  return useQuery({
    queryKey: ['/stock', 'for-counting'],
    queryFn: async ({ signal }) => {
      const items: StockItem[] = [];
      for (;;) {
        const page = await stockList({ offset: items.length, limit: 200 }, { signal });
        items.push(...page.results);
        if (!page.next || page.results.length === 0) return items;
      }
    },
    staleTime: 5 * 60_000,
  });
}

/** Past stock counts, newest first, page by page. */
export function useCountPages() {
  return useInfiniteQuery({
    queryKey: [...getStockCountsListQueryKey(), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      stockCountsList(pageParam ? { cursor: pageParam } : {}, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => cursorOf(last.next),
  });
}

/**
 * After a correction or a count, everything that shows stock is read again: this screen, the
 * product pages, an item's history and Home's "running low".
 */
export function stockChanged(queryClient: QueryClient) {
  const shows = ['/stock', '/products', '/variants', '/reports'];
  void queryClient.invalidateQueries({
    predicate: (query) => {
      const [first] = query.queryKey;
      return typeof first === 'string' && shows.some((path) => first.startsWith(path));
    },
  });
}
