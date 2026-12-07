import type { Shop } from '@/api/model';

import { BillPaper, type PrintedBill } from './BillPrint';
import { usePrint } from './use-print';

/** Print a bill. Render `sheet` anywhere: only it goes to the printer (bill.module.css). */
export function useBillPrint(shop: Shop | undefined) {
  return usePrint<PrintedBill>((bill) => (shop ? <BillPaper bill={bill} shop={shop} /> : null));
}
