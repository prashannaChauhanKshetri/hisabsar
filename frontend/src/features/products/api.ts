// Products data hooks on top of the generated client (src/api, never edited).

import { useInfiniteQuery, type QueryClient } from '@tanstack/react-query';

import {
  getProductsListQueryKey,
  getProductsRetrieveQueryKey,
  getVariantsMovementsQueryKey,
  getVariantsPriceChangesQueryKey,
  productsList,
  variantsMovements,
  variantsPriceChanges,
} from '@/api/hisabsar';
import type { Product, ProductsListParams, Variant } from '@/api/model';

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

/** One variant's stock ledger, newest first, page by page. */
export function useMovementPages(variantId: string) {
  return useInfiniteQuery({
    queryKey: [...getVariantsMovementsQueryKey(variantId), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      variantsMovements(variantId, pageParam ? { cursor: pageParam } : {}, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => cursorOf(last.next),
  });
}

/** One variant's price history, newest first, page by page. */
export function usePriceChangePages(variantId: string) {
  return useInfiniteQuery({
    queryKey: [...getVariantsPriceChangesQueryKey(variantId), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      variantsPriceChanges(variantId, pageParam ? { cursor: pageParam } : {}, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => cursorOf(last.next),
  });
}

/**
 * After a save, show the server's answer at once: the product on its own page, and a fresh list
 * next time the list is opened.
 */
export function productSaved(queryClient: QueryClient, product: Product) {
  queryClient.setQueryData(getProductsRetrieveQueryKey(product.id), product);
  void queryClient.invalidateQueries({ queryKey: getProductsListQueryKey() });
}

/** A variant changed (price, cost, on sale): swap it into its product. */
export function variantSaved(queryClient: QueryClient, productId: string, variant: Variant) {
  const key = getProductsRetrieveQueryKey(productId);
  const product = queryClient.getQueryData<Product>(key);
  if (product) {
    productSaved(queryClient, {
      ...product,
      variants: product.variants.map((v) => (v.id === variant.id ? variant : v)),
    });
  }
  void queryClient.invalidateQueries({ queryKey: getVariantsPriceChangesQueryKey(variant.id) });
}
