import type { Shop } from '@/api/model';
import type { PrintedBill } from '@/components/ui/BillPrint';
import { computeBill } from '@/lib/bill-maths';

const LINES = [
  {
    name: 'Embroidered georgette kurtha set with printed chiffon dupatta',
    code: 'A-1207',
    size: 'XL',
    colour: 'Bottle green',
    qty: 1,
    unitPriceNpr: 4850,
    discount: { type: 'percent' as const, value: 10 },
  },
  {
    name: 'Daily wear cotton kurtha',
    code: 'IK-107',
    size: 'Free size',
    colour: 'Black',
    qty: 2,
    unitPriceNpr: 1250,
    discount: null,
  },
];

/**
 * A bill with every line a real one can have, worked out with the shop's VAT like a real bill: a long
 * name that wraps, a line discount, a bill discount, cash and QR with change. Marked as a test.
 */
export function testBill(shop: Shop, now: Date): PrintedBill {
  const billDiscount = { type: 'npr' as const, value: 100 };
  const amounts = computeBill(LINES, {
    billDiscount,
    vatMode: shop.vatMode,
    vatRateBp: shop.vatRateBp,
  });
  const qrNpr = 2000;
  const cashNpr = amounts.totalNpr - qrNpr;
  const tenderedNpr = Math.ceil(cashNpr / 500) * 500;
  return {
    billNo: 'TEST',
    billedAt: now.toISOString(),
    vatMode: shop.vatMode,
    vatRateBp: shop.vatRateBp,
    lines: LINES.map((line, i) => ({
      ...line,
      nameNe: '',
      lineDiscountNpr: amounts.lines[i]?.lineDiscountNpr ?? 0,
    })),
    subtotalNpr: amounts.subtotalNpr,
    discountNpr: amounts.discountNpr,
    vatNpr: amounts.vatNpr,
    totalNpr: amounts.totalNpr,
    payments: [
      { method: 'CASH', amountNpr: cashNpr, tenderedNpr },
      { method: 'QR_STATIC', amountNpr: qrNpr },
    ],
    changeNpr: tenderedNpr - cashNpr,
    test: true,
  };
}
