// The size x colour grid as data: which cells exist, and what gets sent to the API.
// Pure functions, so the rules are unit-tested without rendering anything.

import type { Option, Variant, VariantInputRequest } from '@/api/model';

export interface Cell {
  priceNpr: number | null;
  openingQty: number | null;
}

/** One key per cell. A missing size or colour is '' (single-size or single-colour products). */
export function cellKey(size: string, colour: string): string {
  return `${size}\u0000${colour}`;
}

/** Every (size, colour) pair the chosen options make. No sizes and no colours = one variant. */
export function gridPairs(sizes: string[], colours: string[]): [string, string][] {
  const s = sizes.length ? sizes : [''];
  const c = colours.length ? colours : [''];
  return c.flatMap((colour) => s.map((size): [string, string] => [size, colour]));
}

/** "Same price for all": fill every cell's price, keeping the quantities already typed. */
export function fillPrice(
  cells: Record<string, Cell>,
  pairs: [string, string][],
  priceNpr: number,
): Record<string, Cell> {
  const next = { ...cells };
  for (const [size, colour] of pairs) {
    const key = cellKey(size, colour);
    next[key] = { openingQty: next[key]?.openingQty ?? null, priceNpr };
  }
  return next;
}

/** Cells still missing a price: the form shows them and blocks Save (plan §12.5 rule 5). */
export function cellsMissingPrice(cells: Record<string, Cell>, pairs: [string, string][]): number {
  return pairs.filter(([s, c]) => cells[cellKey(s, c)]?.priceNpr == null).length;
}

/** The API payload. Cost applies to every variant (it can differ per variant later, in the editor). */
export function toVariants(
  cells: Record<string, Cell>,
  pairs: [string, string][],
  costNpr: number | null,
): VariantInputRequest[] {
  return pairs.map(([size, colour]) => {
    const cell = cells[cellKey(size, colour)];
    return {
      size,
      colour,
      priceNpr: cell?.priceNpr ?? 0,
      costNpr,
      openingQty: cell?.openingQty ?? 0,
    };
  });
}

/** Pairs the product does not have yet: only these are sent when sizes or colours are added later. */
export function newPairs(pairs: [string, string][], existing: Set<string>): [string, string][] {
  return pairs.filter(([size, colour]) => !existing.has(cellKey(size, colour)));
}

/** Position in the shop's own list (S before M before L); unknown values go last. */
function rankIn(options: Option[]) {
  return (value: string) => {
    const i = options.findIndex((o) => o.value === value);
    return i === -1 ? options.length : i;
  };
}

/** Distinct values in the shop's own order, not in the order the variants were made. */
export function inShopOrder(values: string[], options: Option[]): string[] {
  const rank = rankIn(options);
  return [...new Set(values.filter(Boolean))].sort((a, b) => rank(a) - rank(b));
}

/** Variants grouped by colour, then by size, each in the shop's order. */
export function sortVariants(variants: Variant[], options: Option[]): Variant[] {
  const size = rankIn(options.filter((o) => o.kind === 'size'));
  const colour = rankIn(options.filter((o) => o.kind === 'colour'));
  return [...variants].sort(
    (a, b) => colour(a.colour) - colour(b.colour) || size(a.size) - size(b.size),
  );
}
