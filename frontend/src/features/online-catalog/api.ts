import { type QueryClient, useInfiniteQuery } from '@tanstack/react-query';

import {
  getCatalogSettingsRetrieveQueryKey,
  getProductsListQueryKey,
  getProductsRetrieveQueryKey,
  productsList,
} from '@/api/hisabsar';
import type { Product, ProductsListParams } from '@/api/model';
import { cursorOf } from '@/lib/cursor';

/** Products on sale, a page at a time, for choosing what the catalog shows. */
export function useCatalogProductPages(params: Omit<ProductsListParams, 'cursor'>) {
  return useInfiniteQuery({
    queryKey: [...getProductsListQueryKey(params), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      productsList({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => cursorOf(last.next),
  });
}

/** A product was shown or hidden: its page, the lists and the catalog's count follow. */
export function productChosen(queryClient: QueryClient, product: Product) {
  queryClient.setQueryData(getProductsRetrieveQueryKey(product.id), product);
  void queryClient.invalidateQueries({ queryKey: getProductsListQueryKey() });
  void queryClient.invalidateQueries({ queryKey: getCatalogSettingsRetrieveQueryKey() });
}
