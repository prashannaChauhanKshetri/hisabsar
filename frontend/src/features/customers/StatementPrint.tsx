import { useTranslation } from 'react-i18next';

import type { Customer, CustomerLedgerEntry } from '@/api/model';
import { formatBs } from '@/lib/calendar';
import { formatNpr, formatRupees } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import classes from './customers.module.css';
import { formatPhone } from '@/lib/phone';
import { useEntryWords, wordsText } from './words';

export interface StatementToPrint {
  customer: Customer;
  /** Newest first, as the API gives them; printed oldest first, as a statement reads. */
  entries: CustomerLedgerEntry[];
  /** More lines than were fetched: the oldest are left out. */
  more: boolean;
  printedAt: Date;
}

/** A customer's statement on A4, to hand over: every line with what was owed after it. */
export function StatementPrint({
  shopName,
  statement,
}: {
  shopName: string;
  statement: StatementToPrint;
}) {
  const { t } = useTranslation();
  const { language, nepaliDigits } = usePreferences();
  const words = useEntryWords();
  const { customer, entries, more, printedAt } = statement;
  const day = (at: Date) => formatBs(at, { language, nepaliDigits });
  const rupees = (npr: number) => formatRupees(npr, { nepaliDigits });
  const npr = (value: number) => formatNpr(value, { nepaliDigits });
  const owedWord =
    customer.balanceNpr > 0
      ? t('customers.owes')
      : customer.balanceNpr < 0
        ? t('customers.paidAhead')
        : t('customers.settled');

  return (
    <article className={classes.paper}>
      <header className={classes.paperHead}>
        <div>
          <h1>{shopName}</h1>
          <div>{t('customers.statementOf', { date: day(printedAt) })}</div>
        </div>
        <div>
          <h2>{customer.name}</h2>
          <div>{formatPhone(customer.phone)}</div>
          {customer.address && <div>{customer.address}</div>}
        </div>
      </header>
      <div className={classes.paperTotals}>
        <div>
          {owedWord}
          {customer.balanceNpr !== 0 && <strong>{npr(Math.abs(customer.balanceNpr))}</strong>}
        </div>
        {customer.overdueNpr > 0 && (
          <div>
            {t('customers.overdue')}
            <strong>{npr(customer.overdueNpr)}</strong>
          </div>
        )}
      </div>
      <table className={classes.paperTable}>
        <thead>
          <tr>
            <th>{t('customers.printDate')}</th>
            <th className={classes.what}>{t('customers.printWhat')}</th>
            <th className={classes.num}>{t('customers.printAmount')}</th>
            <th className={classes.num}>{t('customers.balanceAfter')}</th>
          </tr>
        </thead>
        <tbody>
          {entries.length === 0 && (
            <tr>
              <td colSpan={4}>{t('customers.emptyStatementTitle')}</td>
            </tr>
          )}
          {[...entries].reverse().map((entry) => (
            <tr key={entry.id}>
              <td className={classes.num}>{day(new Date(entry.at))}</td>
              <td>
                {wordsText(words(entry))}
                {entry.reversed && ` (${t('customers.reversedMark')})`}
                {entry.note && ` · ${entry.note}`}
              </td>
              <td className={classes.num}>
                {entry.amountNpr > 0 ? '+' : '−'}
                {rupees(Math.abs(entry.amountNpr))}
              </td>
              <td className={classes.num}>{rupees(entry.balanceAfterNpr)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <footer className={classes.paperFoot}>
        {more && <p>{t('customers.printOlderLeftOut')}</p>}
        <p>{t('customers.printFoot')}</p>
      </footer>
    </article>
  );
}
