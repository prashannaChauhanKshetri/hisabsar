// The shop's items (every size and colour) on the device, for screens that scan tags: a stock
// count and a purchase. A scanned tag is found here at once (the camera needs an answer straight
// away), and a dropped connection does not stop the work.

import { useQuery } from '@tanstack/react-query';

import { stockList } from '@/api/hisabsar';
import type { StockItem } from '@/api/model';

/** Every item of the shop, loaded page by page once, kept for five minutes. */
export function useShopItems() {
  return useQuery({
    queryKey: ['/stock', 'for-scanning'],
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

/** Typed search: barcode, name (either language) or design code, a few at a time. */
export function findItems(items: readonly StockItem[], query: string, max = 20): StockItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return items
    .filter(
      (i) =>
        i.barcode === q ||
        i.code.toLowerCase().includes(q) ||
        i.name.toLowerCase().includes(q) ||
        i.nameNe.includes(q),
    )
    .slice(0, max);
}

/** "Maroon · M"; empty for a design sold as a single item. */
export function sizeAndColour(item: Pick<StockItem, 'colour' | 'size'>): string {
  return [item.colour, item.size].filter(Boolean).join(' · ');
}
