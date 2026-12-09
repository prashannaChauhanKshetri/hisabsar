import { useTranslation } from 'react-i18next';

import { getReportsPurchasesExportUrl, useReportsPurchases } from '@/api/hisabsar';
import type { PurchasesRow } from '@/api/model';
import { API_BASE } from '@/lib/api-client';
import { usePreferences } from '@/lib/preferences';

import type { ReportColumn } from '@/components/report/ReportTable';
import { ReportFrame, type ReportView } from '@/components/report/ReportFrame';
import type { ReportProps } from './reports';

/** R6: per supplier, bills dated in the period, what was paid in it, and what is owed now. */
export function PurchasesBySupplier({
  days,
  valid,
  problem,
  controls,
  shopName,
  periodText,
}: ReportProps) {
  const { t, i18n } = useTranslation();
  const { calendarDisplay } = usePreferences();
  const query = useReportsPurchases(days, {
    query: { enabled: valid, placeholderData: (previous) => previous },
  });

  const data = query.data;
  const anyVat = data?.rows.some((r) => r.vatNpr !== 0) ?? false;
  const columns: ReportColumn<PurchasesRow>[] = [
    {
      key: 'purchases',
      label: t('reports.purchaseBills'),
      kind: 'count',
      value: (r) => r.purchases,
      from: 'md',
    },
    {
      key: 'pieces',
      label: t('reports.pieces'),
      kind: 'count',
      value: (r) => r.pieces,
      from: 'xl',
    },
    ...(anyVat
      ? [
          {
            key: 'subtotal',
            label: t('reports.beforeVat'),
            kind: 'money' as const,
            value: (r: PurchasesRow) => r.subtotalNpr,
            from: 'xl' as const,
          },
          {
            key: 'vat',
            label: t('reports.vatAmount'),
            kind: 'money' as const,
            value: (r: PurchasesRow) => r.vatNpr,
            from: 'lg' as const,
          },
        ]
      : []),
    {
      key: 'total',
      label: t('reports.purchased'),
      kind: 'money',
      value: (r) => r.totalNpr,
      lead: true,
    },
    { key: 'paid', label: t('reports.paidInPeriod'), kind: 'money', value: (r) => r.paidNpr },
    { key: 'owed', label: t('reports.owedNow'), kind: 'money', value: (r) => r.owedNpr },
  ];
  const view: ReportView<PurchasesRow> | null = data
    ? {
        heading: t('reports.supplier'),
        rows: data.rows,
        total: data.total,
        rowKey: (r) => r.key,
        rowLabel: (r) => r.name,
        note: t('reports.purchasesNote'),
        empty: data.rows.length === 0,
        emptyTitle: t('reports.emptyTitle'),
        emptyBody: t('reports.purchasesEmptyBody'),
        columns,
      }
    : null;

  const calendar = calendarDisplay === 'ad' ? 'ad' : 'bs';
  return (
    <ReportFrame
      title={t('reports.purchases')}
      controls={controls}
      query={query}
      view={view}
      excelHref={
        valid
          ? `${API_BASE}${getReportsPurchasesExportUrl({ ...days, calendar, language: i18n.language === 'ne' ? 'ne' : 'en' })}`
          : null
      }
      shopName={shopName}
      periodText={periodText}
      problem={problem}
    />
  );
}
