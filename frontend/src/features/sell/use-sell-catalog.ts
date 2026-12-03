import { useLiveQuery } from 'dexie-react-hooks';

import type { Shop, SyncCategory, SyncOption, SyncProduct, SyncVariant } from '@/api/model';
import { deviceDb } from '@/lib/offline/db';
import { unsyncedQtyByVariant } from '@/lib/offline/outbox';

export interface SellCatalog {
  shop: Shop;
  categories: SyncCategory[];
  /** Sizes and colours, each in the shop's order. */
  sizes: SyncOption[];
  colours: SyncOption[];
  /** Products on sale. */
  products: SyncProduct[];
  /** Variants on sale, per product. */
  variantsOf: Map<string, SyncVariant[]>;
  allVariants: SyncVariant[];
  /** Stock shown at the counter: last known level minus what this device sold and has not sent. */
  onHand: (variantId: string) => number;
}

const bySortOrder = <T extends { sortOrder: number }>(a: T, b: T) => a.sortOrder - b.sortOrder;

/**
 * The counter's catalog, read live from the device database: it updates by itself after every
 * pull and every sale. `undefined` while loading; `null` when nothing has been pulled yet.
 */
export function useSellCatalog(): SellCatalog | null | undefined {
  return useLiveQuery(async () => {
    const [shop, categories, options, products, variants, stock, unsynced] = await Promise.all([
      deviceDb.shop(),
      deviceDb.categories.toArray(),
      deviceDb.options.toArray(),
      deviceDb.products.toArray(),
      deviceDb.variants.toArray(),
      deviceDb.stock.toArray(),
      unsyncedQtyByVariant(deviceDb),
    ]);
    if (!shop) return null;

    const onSale = variants.filter((v) => v.isActive);
    const variantsOf = new Map<string, SyncVariant[]>();
    for (const v of onSale)
      variantsOf.set(v.productId, [...(variantsOf.get(v.productId) ?? []), v]);
    const levels = new Map(stock.map((s) => [s.variantId, s.onHand]));
    options.sort(bySortOrder);

    return {
      shop,
      categories: categories.sort(bySortOrder),
      sizes: options.filter((o) => o.kind === 'size'),
      colours: options.filter((o) => o.kind === 'colour'),
      products: products.filter((p) => p.isActive && variantsOf.has(p.id)),
      variantsOf,
      allVariants: onSale,
      onHand: (variantId: string) => (levels.get(variantId) ?? 0) - (unsynced.get(variantId) ?? 0),
    };
  });
}
