import { useTranslation } from 'react-i18next';

import { getReportsPaymentsExportUrl, useReportsPayments } from '@/api/hisabsar';
import type { PaymentMethodsRow } from '@/api/model';
import { API_BASE } from '@/lib/api-client';

import { useSpanLabels } from './labels';
import { keepSameRows } from '@/components/report/periods';
import { ReportFrame, type ReportView } from '@/components/report/ReportFrame';
import type { ReportProps } from './reports';

const givenBack = (r: PaymentMethodsRow) => r.givenBackCashNpr + r.givenBackQrNpr;
const received = (r: PaymentMethodsRow) => r.receivedCashNpr + r.receivedQrNpr + r.receivedBankNpr;

/**
 * R3: per day or month, how money came: cash, QR and credit on bills, given back, credit paid back.
 * The screen joins cash and QR given back, and the three ways credit is paid back; Excel has each.
 */
export function PaymentMethods({
  days,
  by,
  valid,
  problem,
  controls,
  rowsControl,
  shopName,
  periodText,
}: ReportProps) {
  const { t, i18n } = useTranslation();
  const labels = useSpanLabels(by);
  const params = { ...days, by, calendar: labels.calendar };
  const query = useReportsPayments(params, {
    query: { enabled: valid, placeholderData: keepSameRows(by, labels.calendar) },
  });

  const data = query.data;
  const view: ReportView<PaymentMethodsRow> | null = data
    ? {
        heading: by === 'day' ? t('reports.day') : t('reports.month'),
        rows: data.rows,
        total: data.total,
        rowKey: (r) => r.firstDay,
        rowLabel: labels.full,
        latestFirst: true,
        note: t('reports.paymentsNote'),
        empty:
          data.total.cashNpr + data.total.qrNpr + data.total.creditNpr === 0 &&
          givenBack(data.total) + received(data.total) === 0,
        columns: [
          { key: 'cash', label: t('reports.cash'), kind: 'money', value: (r) => r.cashNpr },
          { key: 'qr', label: t('reports.qr'), kind: 'money', value: (r) => r.qrNpr },
          { key: 'credit', label: t('reports.credit'), kind: 'money', value: (r) => r.creditNpr },
          { key: 'back', label: t('reports.givenBackMoney'), kind: 'money', value: givenBack },
          { key: 'received', label: t('reports.creditReceived'), kind: 'money', value: received },
          {
            key: 'in',
            label: t('reports.moneyIn'),
            kind: 'money',
            value: (r) => r.moneyInNpr,
            lead: true,
          },
        ],
      }
    : null;

  return (
    <ReportFrame
      title={t('reports.payments')}
      controls={
        <>
          {controls}
          {rowsControl}
        </>
      }
      query={query}
      view={view}
      excelHref={
        valid
          ? `${API_BASE}${getReportsPaymentsExportUrl({ ...params, language: i18n.language === 'ne' ? 'ne' : 'en' })}`
          : null
      }
      shopName={shopName}
      periodText={periodText}
      problem={problem}
    />
  );
}
