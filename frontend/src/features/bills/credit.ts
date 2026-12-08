import type { SaleDetail } from '@/api/model';

/** What a bill left on credit (2D) and returns have not yet taken off what the customer owes. */
export function creditLeft(sale: SaleDetail): number {
  const given = sale.payments
    .filter((p) => p.method === 'CREDIT')
    .reduce((sum, p) => sum + p.amountNpr, 0);
  const taken = sale.returns
    .flatMap((r) => r.refunds)
    .filter((r) => r.method === 'CREDIT')
    .reduce((sum, r) => sum + r.amountNpr, 0);
  return Math.max(given - taken, 0);
}
