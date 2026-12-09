// The "To print" list: which variants get labels, and how many of each. Plain functions, so the
// rules are tested apart from the screen.

import type { Product, Variant } from '@/api/model';

import type { LabelItem } from '@/components/ui/labels/Label';

export interface QueueLine {
  item: LabelItem;
  qty: number;
}

/** Most labels for one variant in one go; a roll rarely holds more than 1,000. */
export const MAX_QTY = 999;

export function toItem(product: Product, variant: Variant): LabelItem {
  return {
    variantId: variant.id,
    barcode: variant.barcode,
    name: product.name,
    code: product.code,
    size: variant.size,
    colour: variant.colour,
    priceNpr: variant.priceNpr,
  };
}

/**
 * Add variants not already on the list. A new line starts at the number in stock (one label per
 * piece on the shelf), or 1 when none are counted yet.
 */
export function addLines(
  queue: QueueLine[],
  added: { item: LabelItem; onHand: number }[],
): QueueLine[] {
  const queued = new Set(queue.map((l) => l.item.variantId));
  const fresh = added
    .filter(({ item }) => !queued.has(item.variantId))
    .map(({ item, onHand }) => ({ item, qty: Math.min(Math.max(onHand, 1), MAX_QTY) }));
  return [...queue, ...fresh];
}

export function totalLabels(queue: QueueLine[]): number {
  return queue.reduce((sum, l) => sum + l.qty, 0);
}

/** Every label to print, in list order: three of a variant become three items in a row. */
export function expand(queue: QueueLine[]): LabelItem[] {
  return queue.flatMap((l) => Array.from({ length: l.qty }, () => l.item));
}

/** "Black S" — what tells variants of one product apart. Empty for a single item. */
export function variantText(item: Pick<LabelItem, 'size' | 'colour'>): string {
  return [item.colour, item.size].filter(Boolean).join(' ');
}
