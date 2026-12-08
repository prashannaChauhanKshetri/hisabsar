// Customer data hooks on top of the generated client (src/api, never edited).

import { keepPreviousData, type QueryClient, useInfiniteQuery } from '@tanstack/react-query';

import {
  customersBills,
  customersLedger,
  customersList,
  getCustomersBillsQueryKey,
  getCustomersLedgerQueryKey,
  getCustomersListQueryKey,
} from '@/api/hisabsar';
import type { CustomerLedgerEntry, CustomersListParams } from '@/api/model';
import { cursorOf } from '@/lib/cursor';

export const PAGE_SIZE = 50;
/** A printed statement holds at most this many lines, newest first (ten pages of the list). */
export const PRINT_LINES = 500;

/** Customers, those who owe most first, page by page ("Load more"). */
export function useCustomerPages(params: Omit<CustomersListParams, 'offset' | 'limit'>) {
  return useInfiniteQuery({
    queryKey: [...getCustomersListQueryKey(params), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      customersList({ ...params, offset: pageParam, limit: PAGE_SIZE }, { signal }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, page) => n + page.results.length, 0);
      return last.next ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
  });
}

/** A customer's statement, newest first. */
export function useLedgerPages(customerId: string) {
  return useInfiniteQuery({
    queryKey: [...getCustomersLedgerQueryKey(customerId), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      customersLedger(customerId, pageParam ? { cursor: pageParam } : {}, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => cursorOf(last.next),
  });
}

/** The bills that named this customer, newest first. */
export function useBillPages(customerId: string) {
  return useInfiniteQuery({
    queryKey: [...getCustomersBillsQueryKey(customerId), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      customersBills(customerId, pageParam ? { cursor: pageParam } : {}, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => cursorOf(last.next),
  });
}

/** The statement to print: page after page, up to PRINT_LINES. `more` says some were left out. */
export async function wholeStatement(
  customerId: string,
): Promise<{ entries: CustomerLedgerEntry[]; more: boolean }> {
  const entries: CustomerLedgerEntry[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await customersLedger(customerId, cursor ? { cursor } : {});
    entries.push(...page.results);
    cursor = cursorOf(page.next);
    if (!cursor) return { entries, more: false };
    if (entries.length >= PRINT_LINES) return { entries, more: true };
  }
}

/**
 * After a customer is added or changed, or a payment received or reversed, everything that shows
 * it is read again: customers and their statements, the counter's day and Home.
 */
export function customersChanged(queryClient: QueryClient) {
  const shows = ['/customers', '/cash', '/reports'];
  void queryClient.invalidateQueries({
    predicate: (query) => {
      const [first] = query.queryKey;
      return typeof first === 'string' && shows.some((path) => first.startsWith(path));
    },
  });
}
