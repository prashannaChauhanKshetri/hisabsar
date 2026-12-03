// The shop's own order for sizes and colours (S before M before L), wherever they are listed:
// the product screens and the Sell screen.

interface Ordered {
  value: string;
}

/** Position in the shop's own list; unknown values go last. Options must already be sorted. */
export function rankIn(options: Ordered[]): (value: string) => number {
  return (value: string) => {
    const i = options.findIndex((o) => o.value === value);
    return i === -1 ? options.length : i;
  };
}

/** Distinct values in the shop's own order, not in the order the variants were made. */
export function inShopOrder(values: string[], options: Ordered[]): string[] {
  const rank = rankIn(options);
  return [...new Set(values.filter(Boolean))].sort((a, b) => rank(a) - rank(b));
}
