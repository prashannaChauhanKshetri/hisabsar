// Bill maths on the device: the instant total at the counter, with or without network.
//
// The same rules as the server's apps/sales/pricing.py, and both pass shared/bill-fixtures.json, so
// the till and the server never disagree. The server still recomputes every bill and refuses one
// that does not add up (plan §9). Whole rupees only, every fraction rounded per line, half up
// (ADR 0009).
//
// Per line, in this order:
// 1. gross = unit price × qty
// 2. minus the line's own discount (rupees, or a percent of gross)
// 3. minus its share of the bill discount, spread over the lines in proportion to what is left of
//    each (largest remainder, so the shares add up to the bill discount exactly)
// 4. VAT on what is left: none, included in it, or added on top

import type { DiscountType, VatMode } from '@/api/model';

const BP = 10_000; // basis points in 100 %
export const MAX_VAT_RATE_BP = 5_000;

export interface Discount {
  type: DiscountType;
  /** Rupees, or a whole percent 0–100. */
  value: number;
}

export interface LineInput {
  unitPriceNpr: number;
  qty: number;
  discount: Discount | null;
}

export interface LineAmounts {
  grossNpr: number;
  lineDiscountNpr: number;
  billDiscountNpr: number;
  /** After both discounts; VAT is computed on this. */
  netNpr: number;
  vatNpr: number;
  /** What the customer pays for this line. */
  totalNpr: number;
}

export interface BillAmounts {
  lines: LineAmounts[];
  subtotalNpr: number;
  /** Line discounts plus the bill discount. */
  discountNpr: number;
  vatNpr: number;
  totalNpr: number;
}

export type BillMathsErrorCode = 'invalid_discount' | 'invalid_sale';

/** The bill cannot be computed as given. `code` matches the server's refusal code. */
export class BillMathsError extends Error {
  constructor(
    readonly code: BillMathsErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'BillMathsError';
  }
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Exact a ÷ b rounded down for whole a ≥ 0 and b > 0: no floating-point division involved. */
function floorDiv(a: number, b: number): number {
  return (a - (a % b)) / b;
}

/** numerator / denominator rounded half up, for numerator ≥ 0 and denominator > 0. */
export function halfUp(numerator: number, denominator: number): number {
  return floorDiv(2 * numerator + denominator, 2 * denominator);
}

function discountAmount(discount: Discount | null, base: number): number {
  if (!discount) return 0;
  if (!Number.isInteger(discount.value) || discount.value < 0) {
    throw new BillMathsError('invalid_discount', 'A discount is a whole number, not negative');
  }
  if (discount.type === 'percent') {
    if (discount.value > 100) {
      throw new BillMathsError('invalid_discount', 'A percent discount is at most 100');
    }
    return halfUp(base * discount.value, 100);
  }
  if (discount.value > base) {
    throw new BillMathsError('invalid_discount', 'A discount cannot be more than the amount');
  }
  return discount.value;
}

/**
 * Split `amount` over `weights` in proportion, in whole rupees, adding up exactly. Each share is
 * rounded down; the rupees left go one each to the largest remainders, ties to the larger weight,
 * then to the earlier line.
 */
export function spread(amount: number, weights: number[]): number[] {
  const total = sum(weights);
  if (amount === 0 || total === 0) return weights.map(() => 0);
  const shares = weights.map((w) => floorDiv(amount * w, total));
  const remainders = weights.map((w) => (amount * w) % total);
  const left = amount - sum(shares);
  const order = weights
    .map((_, i) => i)
    .sort(
      (a, b) =>
        (remainders[b] ?? 0) - (remainders[a] ?? 0) ||
        (weights[b] ?? 0) - (weights[a] ?? 0) ||
        a - b,
    );
  for (const i of order.slice(0, left)) shares[i] = (shares[i] ?? 0) + 1;
  return shares;
}

function vatOf(net: number, mode: VatMode, rateBp: number): number {
  if (mode === 'none' || net === 0) return 0;
  if (mode === 'included') return halfUp(net * rateBp, BP + rateBp);
  return halfUp(net * rateBp, BP);
}

export function computeBill(
  lines: LineInput[],
  options: { billDiscount: Discount | null; vatMode: VatMode; vatRateBp: number },
): BillAmounts {
  const { billDiscount, vatMode, vatRateBp } = options;
  if (lines.length === 0)
    throw new BillMathsError('invalid_sale', 'A bill needs at least one line');
  if (
    !['none', 'included', 'added'].includes(vatMode) ||
    vatRateBp < 0 ||
    vatRateBp > MAX_VAT_RATE_BP
  ) {
    throw new BillMathsError('invalid_sale', 'Unknown VAT setting');
  }
  if (
    lines.some(
      (l) =>
        !Number.isInteger(l.qty) ||
        l.qty < 1 ||
        !Number.isInteger(l.unitPriceNpr) ||
        l.unitPriceNpr < 0,
    )
  ) {
    throw new BillMathsError('invalid_sale', 'Quantities are at least 1 and prices at least 0');
  }

  const gross = lines.map((l) => l.unitPriceNpr * l.qty);
  const lineDiscounts = lines.map((l, i) => discountAmount(l.discount, gross[i] ?? 0));
  const afterLine = gross.map((g, i) => g - (lineDiscounts[i] ?? 0));
  const billTotalDiscount = discountAmount(billDiscount, sum(afterLine));
  const shares = spread(billTotalDiscount, afterLine);

  const amounts = gross.map((grossNpr, i): LineAmounts => {
    const billDiscountNpr = shares[i] ?? 0;
    const netNpr = (afterLine[i] ?? 0) - billDiscountNpr;
    const vatNpr = vatOf(netNpr, vatMode, vatRateBp);
    return {
      grossNpr,
      lineDiscountNpr: lineDiscounts[i] ?? 0,
      billDiscountNpr,
      netNpr,
      vatNpr,
      totalNpr: vatMode === 'added' ? netNpr + vatNpr : netNpr,
    };
  });

  return {
    lines: amounts,
    subtotalNpr: sum(gross),
    discountNpr: sum(lineDiscounts) + billTotalDiscount,
    vatNpr: sum(amounts.map((a) => a.vatNpr)),
    totalNpr: sum(amounts.map((a) => a.totalNpr)),
  };
}

/**
 * The part of a line's `amount` for `count` of its `qty` pieces, after `before` came back. The same
 * rule as the server's `share_of`: returning every piece, in any steps, adds up to `amount`.
 */
export function shareOf(amount: number, qty: number, before: number, count: number): number {
  return halfUp(amount * (before + count), qty) - halfUp(amount * before, qty);
}
