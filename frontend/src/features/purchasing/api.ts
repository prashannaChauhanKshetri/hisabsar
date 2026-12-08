// Purchasing data hooks on top of the generated client (src/api, never edited).

import { keepPreviousData, type QueryClient, useInfiniteQuery } from '@tanstack/react-query';

import {
  getPurchasesListQueryKey,
  getSuppliersLedgerQueryKey,
  getSuppliersListQueryKey,
  purchasesList,
  suppliersLedger,
  suppliersList,
} from '@/api/hisabsar';
import type { PurchasesListParams, SuppliersListParams } from '@/api/model';
import { cursorOf } from '@/lib/cursor';

export const PAGE_SIZE = 50;

/** Suppliers, those owed most first, page by page ("Load more"). */
export function useSupplierPages(params: Omit<SuppliersListParams, 'offset' | 'limit'>) {
  return useInfiniteQuery({
    queryKey: [...getSuppliersListQueryKey(params), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      suppliersList({ ...params, offset: pageParam, limit: PAGE_SIZE }, { signal }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, page) => n + page.results.length, 0);
      return last.next ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
  });
}

/** Purchases, newest supplier bill first. */
export function usePurchasePages(params: Omit<PurchasesListParams, 'cursor' | 'limit'>) {
  return useInfiniteQuery({
    queryKey: [...getPurchasesListQueryKey(params), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      purchasesList({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => cursorOf(last.next),
    placeholderData: keepPreviousData,
  });
}

/** A supplier's statement, newest first. */
export function useLedgerPages(supplierId: string) {
  return useInfiniteQuery({
    queryKey: [...getSuppliersLedgerQueryKey(supplierId), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      suppliersLedger(supplierId, pageParam ? { cursor: pageParam } : {}, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => cursorOf(last.next),
  });
}

/**
 * After a purchase, a cancel or a payment, everything that shows it is read again: suppliers and
 * their statements, purchases, and (pieces and costs changed) stock, products and Home.
 */
export function purchasingChanged(queryClient: QueryClient) {
  const shows = ['/suppliers', '/purchases', '/stock', '/products', '/variants', '/reports'];
  void queryClient.invalidateQueries({
    predicate: (query) => {
      const [first] = query.queryKey;
      return typeof first === 'string' && shows.some((path) => first.startsWith(path));
    },
  });
}
