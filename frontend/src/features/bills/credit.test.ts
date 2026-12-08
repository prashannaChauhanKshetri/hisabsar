import { describe, expect, it } from 'vitest';

import type { SaleDetail, SaleReturn } from '@/api/model';

import { creditLeft } from './credit';
import { printedBill, returnSlip } from './printed';

const line = {
  id: 'line-1',
  productName: 'Cotton kurtha',
  productNameNe: 'सुती कुर्था',
  productCode: 'KUR-001',
  size: 'M',
  colour: 'Maroon',
  qty: 2,
  unitPriceNpr: 2450,
  lineDiscountNpr: 0,
  totalNpr: 4900,
  returnedQty: 1,
};

const returned: SaleReturn = {
  id: 'ret-1',
  returnNo: 'FEM-01-8283-R000001',
  returnedAt: '2026-12-08T05:00:00Z',
  vatNpr: 0,
  totalNpr: 2450,
  lines: [{ saleLineId: 'line-1', qty: 1, damaged: false }],
  refunds: [
    { method: 'CREDIT', amountNpr: 1900 },
    { method: 'CASH', amountNpr: 550 },
  ],
};

const sale = {
  id: 'sale-1',
  status: 'COMPLETED',
  billNo: 'FEM-01-8283-000001',
  printedBillNo: '',
  billedAt: '2026-12-01T05:00:00Z',
  itemCount: 2,
  totalNpr: 4900,
  payments: [
    { method: 'CASH', amountNpr: 3000, tenderedNpr: 3000, changeNpr: 0 },
    { method: 'CREDIT', amountNpr: 1900, tenderedNpr: null, changeNpr: 0 },
  ],
  customerId: 'cust-1',
  customerName: 'Sita Sharma',
  customerPhone: '9858021234',
  returnedNpr: 2450,
  vatMode: 'none',
  vatRateBp: 0,
  subtotalNpr: 4900,
  discountNpr: 0,
  vatNpr: 0,
  lines: [line],
  cancelledAt: null,
  cancelReason: '',
  refunds: [],
  returns: [returned],
  givenBack: [],
} as unknown as SaleDetail;

describe('a bill left on credit', () => {
  it('has as much credit left as returns have not taken off', () => {
    expect(creditLeft(sale)).toBe(0);
    expect(creditLeft({ ...sale, returns: [] })).toBe(1900);
  });

  it('names the customer when printed again', () => {
    expect(printedBill(sale).customer).toEqual({ name: 'Sita Sharma', phone: '9858021234' });
    expect(printedBill({ ...sale, customerId: null, customerName: '' }).customer).toBeNull();
  });

  it('prints what came off the credit apart from the money given back', () => {
    const slip = returnSlip(sale, returned);
    expect(slip.payments).toEqual([{ method: 'CASH', amountNpr: 550 }]);
    expect(slip.givenBack).toEqual([{ method: 'CREDIT', amountNpr: 1900 }]);
  });
});
