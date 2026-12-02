// Products data hooks on top of the generated client (src/api, never edited).

import { useInfiniteQuery } from '@tanstack/react-query';

import { getProductsListQueryKey, productsList } from '@/api/hisabsar';
import type { ProductsListParams } from '@/api/model';

/** The API's `next` link carries the cursor for the following page. */
export function cursorOf(nextUrl: string | null | undefined): string | undefined {
  if (!nextUrl) return undefined;
  return new URL(nextUrl, window.location.origin).searchParams.get('cursor') ?? undefined;
}

/** Products page by page ("Load more"), newest first, filtered by search and category. */
export function useProductPages(params: Omit<ProductsListParams, 'cursor'>) {
  return useInfiniteQuery({
    queryKey: [...getProductsListQueryKey(params), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      productsList({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => cursorOf(last.next),
  });
}
