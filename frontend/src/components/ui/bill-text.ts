// A bill as a WhatsApp message (plan §12.5 rule 4, Q29): the printed bill's content as plain text,
// in English with English digits like the paper. WhatsApp shows *text* in bold.

import type { TFunction } from 'i18next';

import type { Shop } from '@/api/model';
import { formatBs, formatTime } from '@/lib/calendar';
import { formatRupees } from '@/lib/money';

import type { PrintedBill } from './BillPrint';

export function billText(bill: PrintedBill, shop: Shop, t: TFunction): string {
  const rupees = (npr: number) => formatRupees(npr);
  const billedAt = new Date(bill.billedAt);
  const vatOn = bill.vatMode !== 'none';
  const rate = String(bill.vatRateBp / 100);
  const paid = (method: string) => bill.payments.find((p) => p.method === method);
  const cash = paid('CASH');
  const qr = paid('QR_STATIC');
  const credit = paid('CREDIT');
  const exchange = paid('EXCHANGE');
  const pair = (label: string, npr: number, sign = '') => `${label}: ${sign}NPR ${rupees(npr)}`;

  const text = [
    `*${shop.name}*`,
    vatOn ? t('bill.taxInvoice') : t('bill.estimate'),
    `${t('bill.number')} ${bill.billNo}`,
    `${t('bill.date')}: ${formatBs(billedAt, { language: 'en' })}, ${formatTime(billedAt)}`,
    '',
    ...bill.lines.flatMap((line) => {
      const kind = [line.size, line.colour].filter(Boolean).join(', ');
      return [
        `${line.name}${kind ? ` (${kind})` : ''} ${line.code}`.trim(),
        `  ${String(line.qty)} × ${rupees(line.unitPriceNpr)} = ${rupees(line.unitPriceNpr * line.qty)}`,
        ...(line.lineDiscountNpr > 0
          ? [`  ${t('bill.lineDiscount')}: −${rupees(line.lineDiscountNpr)}`]
          : []),
      ];
    }),
    '',
    ...(bill.discountNpr > 0 ? [pair(t('bill.discount'), bill.discountNpr, '−')] : []),
    ...(vatOn
      ? [
          pair(
            bill.vatMode === 'included'
              ? t('bill.vatIncluded', { rate, latinDigits: true })
              : t('bill.vat', { rate, latinDigits: true }),
            bill.vatNpr,
          ),
        ]
      : []),
    `*${pair(t('bill.total'), bill.totalNpr)}*`,
    ...(exchange ? [pair(t('bill.exchange'), exchange.amountNpr)] : []),
    ...(cash ? [pair(t('bill.cash'), cash.tenderedNpr ?? cash.amountNpr)] : []),
    ...(qr ? [pair(t('bill.qr'), qr.amountNpr)] : []),
    ...(credit ? [pair(t('bill.credit'), credit.amountNpr)] : []),
    ...(bill.changeNpr > 0 ? [pair(t('bill.change'), bill.changeNpr)] : []),
    ...(shop.billFooter ? ['', shop.billFooter] : []),
  ];
  return text.join('\n');
}

/** A Nepali mobile number (98…, 97…, 96…), the only kind WhatsApp can reach. */
export function whatsappLink(phoneDigits: string, text: string): string | null {
  if (!/^9\d{9}$/.test(phoneDigits)) return null;
  return `https://wa.me/977${phoneDigits}?text=${encodeURIComponent(text)}`;
}
