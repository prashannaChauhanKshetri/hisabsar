import { Fragment } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import type { Shop } from '@/api/model';
import { computeBill } from '@/lib/bill-maths';
import { formatBs, NEPAL_TIME_ZONE } from '@/lib/calendar';
import { formatRupees } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import classes from './bill.module.css';
import type { CompletedSale } from './CheckoutPanel';
import { localName } from './search';

interface BillPrintProps {
  sale: CompletedSale;
  shop: Shop;
  registerCode: string;
}

const clock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: NEPAL_TIME_ZONE,
});

/**
 * The bill as the 80 mm printer receives it (plan §2a). With no VAT it is an Estimate that says it
 * is not a tax invoice; with VAT, a Tax invoice with the PAN/VAT number and the VAT line. Hidden on
 * screen; a portal into <body>, so the print CSS can hide everything else.
 */
export function BillPrint({ sale, shop, registerCode }: BillPrintProps) {
  const { t, i18n } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const { sale: bill } = sale.bill;
  const amounts = computeBill(
    bill.lines.map((l) => ({ ...l, discount: l.discount ?? null })),
    {
      billDiscount: bill.billDiscount ?? null,
      vatMode: bill.vatMode,
      vatRateBp: bill.vatRateBp,
    },
  );
  const rupees = (npr: number) => formatRupees(npr, { nepaliDigits });
  const billedAt = new Date(bill.billedAt);
  const vatOn = bill.vatMode !== 'none';
  const vatRate = String(bill.vatRateBp / 100);
  const cash = bill.payments.find((p) => p.method === 'CASH');
  const qr = bill.payments.find((p) => p.method === 'QR_STATIC');

  return createPortal(
    <div data-print-root className={classes.printRoot}>
      <style>{'@page { size: 80mm auto; margin: 4mm; }'}</style>
      <div className={classes.bill}>
        <div className={classes.center}>
          {shop.logoUrl && <img src={shop.logoUrl} alt="" className={classes.logo} />}
          <div className={classes.shopName}>{shop.name}</div>
          {shop.legalName && shop.legalName !== shop.name && <div>{shop.legalName}</div>}
          {shop.address && <div>{shop.address}</div>}
          {shop.phone && <div>{t('bill.phone', { phone: shop.phone })}</div>}
          {shop.panVatNo && <div>{t('bill.pan', { pan: shop.panVatNo })}</div>}
        </div>

        <hr className={classes.rule} />
        <div className={classes.center}>
          <div className={classes.kind}>{vatOn ? t('bill.taxInvoice') : t('bill.estimate')}</div>
          {!vatOn && <div className={classes.muted}>{t('bill.notTaxInvoice')}</div>}
        </div>
        <table className={classes.table}>
          <tbody>
            <tr>
              <td>{t('bill.number')}</td>
              <td className={classes.num}>{bill.billNo}</td>
            </tr>
            <tr>
              <td>{t('bill.date')}</td>
              <td className={classes.num}>
                {formatBs(billedAt, {
                  language: i18n.language === 'ne' ? 'ne' : 'en',
                  nepaliDigits,
                })}
                {', '}
                {clock.format(billedAt)}
              </td>
            </tr>
            <tr>
              <td>{t('bill.counter')}</td>
              <td className={classes.num}>{registerCode}</td>
            </tr>
          </tbody>
        </table>

        <hr className={classes.rule} />
        <table className={classes.table}>
          <thead>
            <tr>
              <th>{t('bill.item')}</th>
              <th className={`${classes.colQty ?? ''} ${classes.num ?? ''}`}>{t('bill.qty')}</th>
              <th className={`${classes.colRate ?? ''} ${classes.num ?? ''}`}>{t('bill.rate')}</th>
              <th className={`${classes.colAmount ?? ''} ${classes.num ?? ''}`}>
                {t('bill.amount')}
              </th>
            </tr>
          </thead>
          <tbody>
            {bill.lines.map((line, i) => {
              const item = sale.lines.find((l) => l.variantId === line.variantId);
              const lineAmounts = amounts.lines[i];
              return (
                <Fragment key={line.variantId}>
                  <tr>
                    <td colSpan={4} className={classes.itemName}>
                      {item
                        ? `${localName(item, i18n.language)} (${item.size}, ${item.colour}) ${item.code}`
                        : line.variantId}
                    </td>
                  </tr>
                  <tr>
                    <td />
                    <td className={classes.num}>{rupees(line.qty)}</td>
                    <td className={classes.num}>{rupees(line.unitPriceNpr)}</td>
                    <td className={classes.num}>{rupees(lineAmounts?.grossNpr ?? 0)}</td>
                  </tr>
                  {lineAmounts && lineAmounts.lineDiscountNpr > 0 && (
                    <tr className={classes.muted}>
                      <td colSpan={3}>{t('bill.lineDiscount')}</td>
                      <td className={classes.num}>−{rupees(lineAmounts.lineDiscountNpr)}</td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>

        <hr className={classes.rule} />
        <table className={classes.table}>
          <tbody>
            <tr>
              <td>{t('bill.subtotal')}</td>
              <td className={classes.num}>{rupees(amounts.subtotalNpr)}</td>
            </tr>
            {amounts.discountNpr > 0 && (
              <tr>
                <td>{t('bill.discount')}</td>
                <td className={classes.num}>−{rupees(amounts.discountNpr)}</td>
              </tr>
            )}
            {vatOn && (
              <tr>
                <td>
                  {bill.vatMode === 'included'
                    ? t('bill.vatIncluded', { rate: vatRate })
                    : t('bill.vat', { rate: vatRate })}
                </td>
                <td className={classes.num}>{rupees(amounts.vatNpr)}</td>
              </tr>
            )}
            <tr className={classes.total}>
              <td>{t('bill.total')}</td>
              <td className={classes.num}>NPR {rupees(amounts.totalNpr)}</td>
            </tr>
          </tbody>
        </table>

        <hr className={classes.rule} />
        <table className={classes.table}>
          <tbody>
            {cash && (
              <tr>
                <td>{t('bill.cash')}</td>
                <td className={classes.num}>{rupees(cash.tenderedNpr ?? cash.amountNpr)}</td>
              </tr>
            )}
            {qr && (
              <tr>
                <td>{t('bill.qr')}</td>
                <td className={classes.num}>{rupees(qr.amountNpr)}</td>
              </tr>
            )}
            {sale.changeNpr > 0 && (
              <tr>
                <td>{t('bill.change')}</td>
                <td className={classes.num}>{rupees(sale.changeNpr)}</td>
              </tr>
            )}
          </tbody>
        </table>

        {shop.billFooter && (
          <>
            <hr className={classes.rule} />
            <div className={classes.center}>{shop.billFooter}</div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
