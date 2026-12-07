import { useTranslation } from 'react-i18next';

import type { CashClosing, CashDay, Shop } from '@/api/model';
import bill from '@/components/ui/bill.module.css';
import { formatBs, formatTime } from '@/lib/calendar';
import { formatRupees } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import classes from './cash.module.css';

interface DayPaperProps {
  day: CashDay & { closing: CashClosing };
  /** Not on this device until the catalog first arrives; the summary prints without it. */
  shop: Shop | undefined;
  /** Printed again later, from the earlier days. */
  copy?: boolean;
}

/** The 80 mm day summary (plan §12.7.9): what the drawer should hold, the count, QR, and a line to
 * sign. Black on white like the bill, also on screen. */
export function DayPaper({ day, shop, copy }: DayPaperProps) {
  const { t, i18n } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const rupees = (npr: number) => formatRupees(npr, { nepaliDigits });
  const signed = (npr: number) =>
    npr > 0 ? `+${rupees(npr)}` : npr < 0 ? `−${rupees(-npr)}` : '0';
  const language = i18n.language === 'ne' ? 'ne' : 'en';
  const when = (iso: string) => {
    const at = new Date(iso);
    return `${formatBs(at, { language, nepaliDigits })}, ${formatTime(at)}`;
  };
  const c = day.closing;
  const s = day.summary;
  const counted = c.notes.filter((n) => n.count > 0);
  const cashRows: [string, number, string][] = [
    [t('cash.floatRow'), s.floatNpr, ''],
    [t('cash.cashSales'), s.cashSalesNpr, '+'],
    [t('cash.cashRefunds'), s.cashRefundsNpr, '−'],
    [t('cash.CASH_IN'), s.cashInNpr, '+'],
    [t('cash.CASH_OUT'), s.cashOutNpr, '−'],
    [t('cash.EXPENSE'), s.expensesNpr, '−'],
  ];

  return (
    <div className={bill.bill}>
      {shop && (
        <>
          <div className={bill.center}>
            <div className={bill.shopName}>{shop.name}</div>
            {shop.address && <div>{shop.address}</div>}
          </div>
          <hr className={bill.rule} />
        </>
      )}
      <div className={bill.center}>
        <div className={bill.kind}>{t('cash.paperTitle')}</div>
        {copy && <div className={bill.kind}>{t('bill.copy')}</div>}
      </div>
      <table className={bill.pairs}>
        <tbody>
          <Pair label={t('bill.counter')} value={day.registerCode} />
          <Pair label={t('cash.paperOpened')} value={when(day.openedAt)} />
          {day.openedBy && <Pair label="" value={day.openedBy} />}
          <Pair label={t('cash.paperClosed')} value={when(c.closedAt)} />
          {c.closedBy && <Pair label="" value={c.closedBy} />}
        </tbody>
      </table>

      <hr className={bill.rule} />
      <table className={bill.pairs}>
        <tbody>
          {cashRows.map(([label, amount, sign]) => (
            <Pair key={label} label={label} value={`${amount > 0 ? sign : ''}${rupees(amount)}`} />
          ))}
          <tr className={bill.total}>
            <td>{t('cash.paperExpected')}</td>
            <td className={bill.num}>NPR {rupees(c.expectedCashNpr)}</td>
          </tr>
        </tbody>
      </table>

      <hr className={bill.rule} />
      <table className={bill.pairs}>
        <tbody>
          {counted.map((n) => (
            <Pair
              key={n.noteNpr}
              label={`${rupees(n.noteNpr)} × ${rupees(n.count)}`}
              value={rupees(n.noteNpr * n.count)}
            />
          ))}
          {c.coinsNpr > 0 && <Pair label={t('cash.coins')} value={rupees(c.coinsNpr)} />}
          <tr className={bill.total}>
            <td>{t('cash.counted')}</td>
            <td className={bill.num}>NPR {rupees(c.countedCashNpr)}</td>
          </tr>
          <Pair label={t('cash.difference')} value={signed(c.countedCashNpr - c.expectedCashNpr)} />
        </tbody>
      </table>
      {c.cashReason && <div className={bill.muted}>{c.cashReason}</div>}

      <hr className={bill.rule} />
      <table className={bill.pairs}>
        <tbody>
          <Pair label={t('cash.qrInHisabsar')} value={rupees(c.qrNpr)} />
          <Pair label={t('cash.qrMerchantShort')} value={rupees(c.qrMerchantNpr)} />
          <Pair label={t('cash.difference')} value={signed(c.qrMerchantNpr - c.qrNpr)} />
        </tbody>
      </table>
      {c.qrReason && <div className={bill.muted}>{c.qrReason}</div>}

      <hr className={bill.rule} />
      <table className={bill.pairs}>
        <tbody>
          <Pair label={t('cash.bills')} value={rupees(s.bills)} />
        </tbody>
      </table>
      {s.lateBills > 0 && (
        <div className={bill.muted}>{t('cash.lateBills', { count: s.lateBills })}</div>
      )}
      {day.movements.length > 0 && (
        <>
          <hr className={bill.rule} />
          <table className={bill.pairs}>
            <tbody>
              {day.movements.map((m) => (
                <Pair
                  key={m.id}
                  label={`${m.note} (${t(`cash.${m.kind}`)})`}
                  value={`${m.kind === 'CASH_IN' ? '+' : '−'}${rupees(m.amountNpr)}`}
                />
              ))}
            </tbody>
          </table>
        </>
      )}

      <div className={classes.signature}>{t('cash.signature')}</div>
    </div>
  );
}

function Pair({ label, value }: { label: string; value: string }) {
  return (
    <tr>
      <td>{label}</td>
      <td className={bill.num}>{value}</td>
    </tr>
  );
}
