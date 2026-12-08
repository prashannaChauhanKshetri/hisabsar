import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import type { PaymentMethod, Shop, VatMode } from '@/api/model';
import { formatBs, formatTime } from '@/lib/calendar';
import { formatRupees } from '@/lib/money';
import { formatPhone } from '@/lib/phone';

import classes from './bill.module.css';

/** What a bill shows, as it was sold: from this device (Sell) or from the server (Bills). */
export interface PrintedBill {
  billNo: string;
  billedAt: string;
  vatMode: VatMode;
  vatRateBp: number;
  lines: {
    name: string;
    nameNe: string;
    code: string;
    size: string;
    colour: string;
    qty: number;
    unitPriceNpr: number;
    lineDiscountNpr: number;
  }[];
  subtotalNpr: number;
  discountNpr: number;
  vatNpr: number;
  totalNpr: number;
  payments: { method: PaymentMethod; amountNpr: number; tenderedNpr?: number | null }[];
  changeNpr: number;
  /** An exchange: the difference given back, when the returned items were worth more. */
  givenBack?: { method: PaymentMethod; amountNpr: number }[];
  /** Printed again later, from Bills. */
  copy?: boolean;
  cancelled?: boolean;
  /** A slip for items taken back from this bill. */
  returnOf?: string;
  /** Printed from the hardware test: not a bill, never numbered or saved. */
  test?: boolean;
  /** Who the bill names (2D); printed so a bill on credit says whose it is. */
  customer?: { name: string; phone: string } | null;
}

interface BillProps {
  bill: PrintedBill;
  shop: Shop;
}

/**
 * What is on the bill (plan §2a). With no VAT it is an Estimate that says it is not a tax invoice;
 * with VAT, a Tax invoice with the PAN/VAT number and the VAT line.
 *
 * Always in English, with English digits (H1): the paper is the same whoever is at the counter.
 */
export function BillPaper({ bill, shop }: BillProps) {
  const { t } = useTranslation(undefined, { lng: 'en' });
  const rupees = (npr: number) => formatRupees(npr);
  const billedAt = new Date(bill.billedAt);
  const vatOn = bill.vatMode !== 'none';
  const vatRate = String(bill.vatRateBp / 100);
  const cash = bill.payments.find((p) => p.method === 'CASH');
  const qr = bill.payments.find((p) => p.method === 'QR_STATIC');
  const exchange = bill.payments.find((p) => p.method === 'EXCHANGE');
  const credit = bill.payments.find((p) => p.method === 'CREDIT');
  const counter = bill.billNo.split('-').at(-3); // none on a test print

  return (
    <div className={classes.bill} lang="en">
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
        <div className={classes.kind}>
          {bill.returnOf ? t('bill.return') : vatOn ? t('bill.taxInvoice') : t('bill.estimate')}
        </div>
        {!vatOn && !bill.returnOf && <div className={classes.muted}>{t('bill.notTaxInvoice')}</div>}
        {bill.cancelled && <div className={classes.kind}>{t('bill.cancelled')}</div>}
        {bill.copy && <div className={classes.kind}>{t('bill.copy')}</div>}
        {bill.test && <div className={classes.kind}>{t('bill.test')}</div>}
      </div>
      <table className={classes.pairs}>
        <tbody>
          <tr>
            <td>{bill.returnOf ? t('bill.returnNumber') : t('bill.number')}</td>
            <td className={classes.num}>{bill.billNo}</td>
          </tr>
          {bill.returnOf && (
            <tr>
              <td>{t('bill.number')}</td>
              <td className={classes.num}>{bill.returnOf}</td>
            </tr>
          )}
          <tr>
            <td>{t('bill.date')}</td>
            <td className={classes.num}>
              {formatBs(billedAt, { language: 'en' })}
              {', '}
              {formatTime(billedAt)}
            </td>
          </tr>
          {counter && (
            <tr>
              <td>{t('bill.counter')}</td>
              <td className={classes.num}>{counter}</td>
            </tr>
          )}
          {bill.customer && (
            <tr>
              <td>{t('bill.customer')}</td>
              <td className={classes.num}>
                {bill.customer.name}
                {bill.customer.phone && (
                  <>
                    <br />
                    {formatPhone(bill.customer.phone)}
                  </>
                )}
              </td>
            </tr>
          )}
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
          {bill.lines.map((line, i) => (
            <Fragment key={i}>
              <tr>
                <td colSpan={4} className={classes.itemName}>
                  {line.name}
                  {(line.size || line.colour) &&
                    ` (${[line.size, line.colour].filter(Boolean).join(', ')})`}{' '}
                  {line.code}
                </td>
              </tr>
              <tr>
                <td />
                <td className={classes.num}>{rupees(line.qty)}</td>
                <td className={classes.num}>{rupees(line.unitPriceNpr)}</td>
                <td className={classes.num}>{rupees(line.unitPriceNpr * line.qty)}</td>
              </tr>
              {line.lineDiscountNpr > 0 && (
                <tr className={classes.muted}>
                  <td colSpan={3}>{t('bill.lineDiscount')}</td>
                  <td className={classes.num}>−{rupees(line.lineDiscountNpr)}</td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>

      <hr className={classes.rule} />
      <table className={classes.pairs}>
        <tbody>
          <tr>
            <td>{t('bill.subtotal')}</td>
            <td className={classes.num}>{rupees(bill.subtotalNpr)}</td>
          </tr>
          {bill.discountNpr > 0 && (
            <tr>
              <td>{t('bill.discount')}</td>
              <td className={classes.num}>−{rupees(bill.discountNpr)}</td>
            </tr>
          )}
          {vatOn && (
            <tr>
              <td>
                {bill.vatMode === 'included'
                  ? t('bill.vatIncluded', { rate: vatRate })
                  : t('bill.vat', { rate: vatRate })}
              </td>
              <td className={classes.num}>{rupees(bill.vatNpr)}</td>
            </tr>
          )}
          <tr className={classes.total}>
            <td>{bill.returnOf ? t('bill.givenBack') : t('bill.total')}</td>
            <td className={classes.num}>NPR {rupees(bill.totalNpr)}</td>
          </tr>
        </tbody>
      </table>

      <hr className={classes.rule} />
      <table className={classes.pairs}>
        <tbody>
          {exchange && (
            <tr>
              <td>{t('bill.exchange')}</td>
              <td className={classes.num}>{rupees(exchange.amountNpr)}</td>
            </tr>
          )}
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
          {credit && (
            <tr>
              <td>{t('bill.credit')}</td>
              <td className={classes.num}>{rupees(credit.amountNpr)}</td>
            </tr>
          )}
          {bill.givenBack?.map((back) => (
            <tr key={back.method}>
              <td>
                {back.method === 'CREDIT'
                  ? t('bill.offCredit')
                  : t('bill.givenBackBy', {
                      method: back.method === 'CASH' ? t('bill.cash') : t('bill.qr'),
                    })}
              </td>
              <td className={classes.num}>{rupees(back.amountNpr)}</td>
            </tr>
          ))}
          {bill.changeNpr > 0 && (
            <tr>
              <td>{t('bill.change')}</td>
              <td className={classes.num}>{rupees(bill.changeNpr)}</td>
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
  );
}
