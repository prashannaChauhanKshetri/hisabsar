// The Stock screen's rules, apart from React: rows grouped by design, and what state an item is in.

import type { StockItem } from '@/api/model';

export interface DesignGroup {
  productId: string;
  name: string;
  nameNe: string;
  code: string;
  category: string;
  items: StockItem[];
}

/**
 * The list comes in design order, each design's sizes and colours together. A design cut across two
 * pages joins up again once the next page is loaded.
 */
export function groupByDesign(items: readonly StockItem[]): DesignGroup[] {
  const groups: DesignGroup[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last?.productId === item.productId) {
      last.items.push(item);
    } else {
      groups.push({
        productId: item.productId,
        name: item.name,
        nameNe: item.nameNe,
        code: item.code,
        category: item.category ?? '',
        items: [item],
      });
    }
  }
  return groups;
}

export type StockStatus = 'below' | 'out' | 'low';

/** Below zero (sold beyond the books, P8), none left, or at or below its low-stock level. */
export function stockStatus(item: Pick<StockItem, 'onHand' | 'lowStockLevel'>): StockStatus | null {
  if (item.onHand < 0) return 'below';
  if (item.onHand === 0) return 'out';
  if (item.onHand <= item.lowStockLevel) return 'low';
  return null;
}

/** "Maroon · M"; empty for a design sold as a single item. */
export function sizeAndColour(item: Pick<StockItem, 'colour' | 'size'>): string {
  return [item.colour, item.size].filter(Boolean).join(' · ');
}
