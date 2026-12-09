import type { SaleDetail, SaleReturn } from '@/api/model';
import type { PrintedBill } from '@/components/ui/BillPrint';

/** The bill as it was printed. */
export function printedBill(sale: SaleDetail): PrintedBill {
  return {
    ...sale,
    lines: sale.lines.map((line) => ({
      ...line,
      name: line.productName,
      nameNe: line.productNameNe,
      code: line.productCode,
    })),
    changeNpr: sale.payments.reduce((sum, p) => sum + p.changeNpr, 0),
    cancelled: sale.status === 'CANCELLED',
    givenBack: sale.givenBack,
    customer: sale.customerName
      ? { name: sale.customerName, phone: sale.customerPhone ?? '' }
      : null,
  };
}

/** The slip for items taken back: at the shop's price, less the discounts the customer had. */
export function returnSlip(sale: SaleDetail, returned: SaleReturn): PrintedBill {
  const bill = printedBill(sale);
  const lines = returned.lines.flatMap((back) => {
    const i = sale.lines.findIndex((line) => line.id === back.saleLineId);
    const line = bill.lines[i];
    return line ? [{ ...line, qty: back.qty, lineDiscountNpr: 0 }] : [];
  });
  const subtotalNpr = lines.reduce((sum, line) => sum + line.unitPriceNpr * line.qty, 0);
  const vatOnTop = sale.vatMode === 'added' ? returned.vatNpr : 0;
  return {
    ...bill,
    billNo: returned.returnNo,
    billedAt: returned.returnedAt,
    returnOf: sale.billNo,
    lines,
    subtotalNpr,
    discountNpr: subtotalNpr + vatOnTop - returned.totalNpr,
    vatNpr: returned.vatNpr,
    totalNpr: returned.totalNpr,
    // What came off their credit is not money given back (Q12).
    payments: returned.refunds.filter((r) => r.method !== 'CREDIT'),
    changeNpr: 0,
    givenBack: returned.refunds.filter((r) => r.method === 'CREDIT'),
  };
}
