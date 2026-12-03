import type { QueryClient } from '@tanstack/react-query';

import { getAuthMeQueryKey, getShopBrandQueryKey, getShopRetrieveQueryKey } from '@/api/hisabsar';
import type { Shop } from '@/api/model';

/**
 * After any change to the shop: Settings shows the saved values at once, and the top bar
 * (the session) and the sign-in page pick up a new name or logo.
 */
export function shopSaved(queryClient: QueryClient, shop: Shop): void {
  queryClient.setQueryData(getShopRetrieveQueryKey(), shop);
  void queryClient.invalidateQueries({ queryKey: getAuthMeQueryKey() });
  void queryClient.invalidateQueries({ queryKey: getShopBrandQueryKey() });
}
