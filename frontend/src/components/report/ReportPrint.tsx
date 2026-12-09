import { useTranslation } from 'react-i18next';

import { formatDate, formatTime } from '@/lib/calendar';
import { usePreferences } from '@/lib/preferences';

import type { ReportView } from './ReportFrame';
import { useFigure } from './figures';
import classes from './report-print.module.css';

/** A report on A4, on its side: every column (also those a narrow screen leaves out), the total. */
export function ReportPrint<Row>({
  shopName,
  title,
  periodText,
  view,
  printedAt,
}: {
  shopName: string;
  title: string;
  periodText: string;
  view: ReportView<Row>;
  printedAt: Date;
}) {
  const { t } = useTranslation();
  const { calendarDisplay, language, nepaliDigits } = usePreferences();
  const figure = useFigure();
  const printed = `${formatDate(printedAt, calendarDisplay, { language, nepaliDigits })} ${formatTime(printedAt, { nepaliDigits })}`;
  return (
    <article className={classes.paper}>
      <header className={classes.head}>
        <div>
          <h1>{shopName}</h1>
          <h2>{title}</h2>
        </div>
        <div className={classes.meta}>
          <div>{periodText}</div>
          <div>{t('reports.printedOn', { date: printed })}</div>
        </div>
      </header>
      <table className={classes.table}>
        <thead>
          <tr>
            <th>{view.heading}</th>
            {view.columns.map((c) => (
              <th key={c.key} className={classes.num}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.rows.map((row) => (
            <tr key={view.rowKey(row)} data-struck={view.rowStruck?.(row) ? true : undefined}>
              <td>
                {view.rowLabel(row)}
                {view.rowDetail && <div className={classes.detail}>{view.rowDetail(row)}</div>}
              </td>
              {view.columns.map((c) => (
                <td key={c.key} className={classes.num}>
                  {figure(c.kind, c.value(row))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th>{t('reports.total')}</th>
            {view.columns.map((c) => (
              <td key={c.key} className={classes.num}>
                {c.noTotal ? '' : figure(c.kind, c.value(view.total))}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      <p className={classes.foot}>
        {t('reports.amountsIn')} {view.note}
      </p>
    </article>
  );
}
