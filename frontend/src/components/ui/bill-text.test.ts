import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import type { Shop } from '@/api/model';

import { billText, whatsappLink } from './bill-text';
import type { PrintedBill } from './BillPrint';

// Keys come back as they are, so the test reads what goes where.
const t = ((key: string, options?: { rate?: string }) =>
  options?.rate ? `${key} ${options.rate}` : key) as unknown as TFunction;

const shop = { name: 'Femina', billFooter: 'Thank you' } as Shop;

const bill: PrintedBill = {
  billNo: 'S2-R1-8283-000042',
  billedAt: '2026-12-09T09:15:00Z',
  vatMode: 'added',
  vatRateBp: 1300,
  lines: [
    {
      name: 'Cotton Kurtha',
      nameNe: '',
      code: 'K-7',
      size: 'M',
      colour: 'Maroon',
      qty: 2,
      unitPriceNpr: 2500,
      lineDiscountNpr: 200,
    },
  ],
  subtotalNpr: 5000,
  discountNpr: 200,
  vatNpr: 624,
  totalNpr: 5424,
  payments: [
    { method: 'CASH', amountNpr: 3424, tenderedNpr: 3500 },
    { method: 'CREDIT', amountNpr: 2000 },
  ],
  changeNpr: 76,
  customer: { name: 'Sita', phone: '9858021234' },
};

describe('a bill as a WhatsApp message', () => {
  it('has the shop, number, lines, total, payments and footer, in English digits', () => {
    const text = billText(bill, shop, t);
    expect(text).toContain('*Femina*');
    expect(text).toContain('bill.number S2-R1-8283-000042');
    expect(text).toContain('Cotton Kurtha (M, Maroon) K-7');
    expect(text).toContain('  2 × 2,500 = 5,000');
    expect(text).toContain('  bill.lineDiscount: −200');
    expect(text).toContain('bill.vat 13: NPR 624');
    expect(text).toContain('*bill.total: NPR 5,424*');
    expect(text).toContain('bill.cash: NPR 3,500');
    expect(text).toContain('bill.credit: NPR 2,000');
    expect(text).toContain('bill.change: NPR 76');
    expect(text.endsWith('Thank you')).toBe(true);
  });

  it('links only to Nepali mobile numbers, with the text encoded', () => {
    expect(whatsappLink('9858021234', 'Bill 1 & 2')).toBe(
      'https://wa.me/9779858021234?text=Bill%201%20%26%202',
    );
    expect(whatsappLink('081520123', 'x')).toBeNull(); // a landline
    expect(whatsappLink('', 'x')).toBeNull();
  });
});
