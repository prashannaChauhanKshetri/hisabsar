// Saving a bill on the device: numbered, totalled and stored in one transaction, before anything
// else (plan §8.1). The sync engine sends it when the network allows.

import type { ExchangeInRequest, PaymentInRequest, SaleInRequest, VatMode } from '@/api/model';

import { BillMathsError, computeBill, type Discount } from '../bill-maths';
import { fiscalYearOf } from '../calendar';
import { billNumber, takeNextSeq } from './bill-numbers';
import type { DeviceDb, OutboxBill } from './db';
import { outboxChanged } from './events';

export interface NewSaleLine {
  variantId: string;
  qty: number;
  /** The price at the counter (S1: changed only through a discount). */
  unitPriceNpr: number;
  discount: Discount | null;
}

export interface NewSale {
  registerId: string;
  /** "R1": goes into the bill number. */
  registerCode: string;
  /** "FEM": the shop's bill prefix, from the last pull. */
  billPrefix: string;
  vatMode: VatMode;
  vatRateBp: number;
  billDiscount: Discount | null;
  lines: NewSaleLine[];
  payments: PaymentInRequest[];
  billedAt?: Date;
  /** Items brought back from another bill that pay part of this one (1D.4). */
  exchange?: ExchangeInRequest;
  /** The customer the bill names (2D); needed when part of it is on credit. */
  customerId?: string | null;
}

/**
 * Number, total and keep a bill. Throws BillMathsError when the bill cannot be made (a bad
 * discount, payments that do not add up): the cashier fixes it before anything is saved.
 */
export async function saveSale(db: DeviceDb, input: NewSale): Promise<OutboxBill> {
  const billedAt = input.billedAt ?? new Date();
  const amounts = computeBill(input.lines, {
    billDiscount: input.billDiscount,
    vatMode: input.vatMode,
    vatRateBp: input.vatRateBp,
  });
  const paid = input.payments.reduce((total, p) => total + p.amountNpr, 0);
  if (input.payments.length === 0 || paid !== amounts.totalNpr) {
    throw new BillMathsError('invalid_sale', 'Payments do not add up to the total');
  }
  if (input.payments.some((p) => p.method === 'CREDIT') && !input.customerId) {
    throw new BillMathsError('invalid_sale', 'Credit needs a named customer');
  }
  const fiscalYear = fiscalYearOf(billedAt).code;

  const bill = await db.transaction('rw', db.counters, db.outbox, async () => {
    const seq = await takeNextSeq(db, input.registerId, fiscalYear);
    const sale: SaleInRequest = {
      clientUuid: crypto.randomUUID(),
      billNo: billNumber(input.billPrefix, input.registerCode, fiscalYear, seq),
      seq,
      billedAt: billedAt.toISOString(),
      vatMode: input.vatMode,
      vatRateBp: input.vatRateBp,
      billDiscount: input.billDiscount,
      lines: input.lines,
      payments: input.payments,
      totals: {
        subtotalNpr: amounts.subtotalNpr,
        discountNpr: amounts.discountNpr,
        vatNpr: amounts.vatNpr,
        totalNpr: amounts.totalNpr,
      },
      ...(input.exchange ? { exchange: input.exchange } : {}),
      ...(input.customerId ? { customerId: input.customerId } : {}),
    };
    const row: OutboxBill = {
      clientUuid: sale.clientUuid,
      registerId: input.registerId,
      sale,
      status: 'pending',
      refusedCode: null,
      createdAt: billedAt.toISOString(),
    };
    await db.outbox.add(row);
    return row;
  });
  outboxChanged();
  return bill;
}

/**
 * Pieces sold on this device and not yet confirmed by the server, per variant. Stock shown at the
 * counter = last known level minus these (plan §3), so a bill made offline shows at once.
 */
export async function unsyncedQtyByVariant(db: DeviceDb): Promise<Map<string, number>> {
  const sold = new Map<string, number>();
  await db.outbox.each((bill) => {
    if (bill.status === 'renumbered') return; // the server has it, and its stock
    for (const line of bill.sale.lines) {
      sold.set(line.variantId, (sold.get(line.variantId) ?? 0) + line.qty);
    }
  });
  return sold;
}

/** For the sync badge: bills waiting to be sent, and bills someone must look at. */
export async function outboxCounts(db: DeviceDb): Promise<{ pending: number; attention: number }> {
  const [pending, attention] = await Promise.all([
    db.outbox.where('status').equals('pending').count(),
    db.outbox.where('status').anyOf('refused', 'renumbered').count(),
  ]);
  return { pending, attention };
}

/** Send a refused bill again, e.g. after a product it needs was put back. */
export async function retryBill(db: DeviceDb, clientUuid: string): Promise<void> {
  await db.outbox.update(clientUuid, { status: 'pending', refusedCode: null });
  outboxChanged();
}

/** Someone has seen the bill's new number. Only a bill the server has can leave this way. */
export async function acceptNewNumber(db: DeviceDb, clientUuid: string): Promise<void> {
  await db.outbox
    .where('clientUuid')
    .equals(clientUuid)
    .and((bill) => bill.status === 'renumbered')
    .delete();
  outboxChanged();
}
