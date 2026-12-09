import type { PrintedBill } from '@/components/ui/BillPrint';
import { computeBill } from '@/lib/bill-maths';
import { formatPhone } from '@/lib/phone';

import type { CompletedSale } from './CheckoutPanel';

/** A bill made on this device, ready to print (no network needed). */
export function printedBill({
  bill,
  lines,
  changeNpr,
  giveBack,
  customer,
}: CompletedSale): PrintedBill {
  const { sale } = bill;
  const amounts = computeBill(
    sale.lines.map((l) => ({ ...l, discount: l.discount ?? null })),
    {
      billDiscount: sale.billDiscount ?? null,
      vatMode: sale.vatMode,
      vatRateBp: sale.vatRateBp,
    },
  );
  return {
    ...sale,
    ...amounts,
    lines: sale.lines.map((line, i) => {
      const item = lines.find((l) => l.variantId === line.variantId);
      return {
        name: item?.name ?? line.variantId,
        nameNe: item?.nameNe ?? '',
        code: item?.code ?? '',
        size: item?.size ?? '',
        colour: item?.colour ?? '',
        qty: line.qty,
        unitPriceNpr: line.unitPriceNpr,
        lineDiscountNpr: amounts.lines[i]?.lineDiscountNpr ?? 0,
      };
    }),
    changeNpr,
    givenBack: giveBack ? [giveBack] : [],
    customer: customer ? { name: customer.name, phone: formatPhone(customer.phone) } : null,
  };
}
