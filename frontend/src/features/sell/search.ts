// Finding items at the counter: a scanned or typed barcode adds the item at once; otherwise the
// words are matched against name, Nepali name, design code and fabric.

import type { SyncProduct, SyncVariant } from '@/api/model';

/** Tiles shown at most; typing narrows the rest. Keeps the grid instant on a cheap tablet. */
export const MAX_RESULTS = 120;

const norm = (text: string) => text.trim().toLowerCase();

/** The variant with exactly this barcode (scanners type it, then Enter). */
export function variantByBarcode(variants: SyncVariant[], query: string): SyncVariant | undefined {
  const code = query.trim();
  return /^\d{4,}$/.test(code) ? variants.find((v) => v.barcode === code) : undefined;
}

/** Products matching every word, design-code matches first, in name order otherwise. */
export function matchProducts(
  products: SyncProduct[],
  query: string,
  categoryId: string | null,
  { keepOrder = false } = {},
): SyncProduct[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  const q = norm(query);
  const found = products.filter((p) => {
    if (categoryId && p.categoryId !== categoryId) return false;
    const text = norm(`${p.name} ${p.nameNe} ${p.code} ${p.fabric}`);
    return words.every((w) => text.includes(w));
  });
  const rank = (p: SyncProduct) => {
    const code = norm(p.code);
    if (q && code === q) return 0;
    if (q && code.startsWith(q)) return 1;
    return 2;
  };
  if (keepOrder) return found;
  return found.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
