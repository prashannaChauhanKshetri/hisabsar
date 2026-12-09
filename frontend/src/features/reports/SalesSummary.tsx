import { Card, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { getReportsSalesSummaryExportUrl, useReportsSalesSummary } from '@/api/hisabsar';
import type { SalesRow } from '@/api/model';
import { hs } from '@/app/tokens';
import { BarChart } from '@/components/ui/BarChart';
import { API_BASE } from '@/lib/api-client';
import { formatNpr } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import { useBillCount, useSpanLabels } from './labels';
import { keepSameRows } from '@/components/report/periods';
import type { ReportProps } from './reports';
import { ReportFrame, type ReportView } from '@/components/report/ReportFrame';
import classes from './reports.module.css';

/** R1: per day or month, bills, sales, discounts, returns and cancels, net sales, VAT. */
export function SalesSummary({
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
  const { nepaliDigits } = usePreferences();
  const labels = useSpanLabels(by);
  const billCount = useBillCount();
  const params = { ...days, by, calendar: labels.calendar };
  const query = useReportsSalesSummary(params, {
    query: { enabled: valid, placeholderData: keepSameRows(by, labels.calendar) },
  });
  const title = t('reports.salesSummary');

  const data = query.data;
  const view: ReportView<SalesRow> | null = data
    ? {
        heading: by === 'day' ? t('reports.day') : t('reports.month'),
        rows: data.rows,
        total: data.total,
        rowKey: (r) => r.firstDay,
        rowLabel: labels.full,
        latestFirst: true,
        note: t('reports.salesNote'),
        empty: data.total.salesNpr === 0 && data.total.givenBackNpr === 0,
        columns: [
          { key: 'bills', label: t('reports.bills'), kind: 'count', value: (r) => r.bills },
          {
            key: 'sales',
            label: t('reports.sales'),
            kind: 'money',
            value: (r) => r.salesNpr,
            from: 'md',
          },
          {
            key: 'discount',
            label: t('reports.discounts'),
            kind: 'money',
            value: (r) => r.discountNpr,
            from: 'lg',
          },
          {
            key: 'back',
            label: t('reports.givenBack'),
            kind: 'money',
            value: (r) => r.givenBackNpr,
          },
          {
            key: 'net',
            label: t('reports.netSales'),
            kind: 'money',
            value: (r) => r.netSalesNpr,
            lead: true,
          },
          // VAT only when there was any: a shop that does not charge it sees no column of zeros.
          ...(data.rows.some((r) => r.vatNpr !== 0)
            ? [
                {
                  key: 'vat',
                  label: t('reports.vat'),
                  kind: 'money' as const,
                  value: (r: SalesRow) => r.vatNpr,
                  from: 'md' as const,
                },
              ]
            : []),
          {
            key: 'average',
            label: t('reports.averageBill'),
            kind: 'money',
            value: (r) => r.averageBillNpr,
            from: 'md',
          },
        ],
      }
    : null;

  const best = data?.rows.reduce<SalesRow | undefined>(
    (found, r) => (found === undefined || r.netSalesNpr > found.netSalesNpr ? r : found),
    undefined,
  );
  const summary =
    best && best.netSalesNpr > 0
      ? t('reports.chartSummary', {
          day: labels.full(best),
          amount: formatNpr(best.netSalesNpr, { nepaliDigits }),
        })
      : t('reports.chartEmpty');
  const chart = data && data.rows.length > 1 && (
    <Card padding="lg" className={classes.chartCard}>
      <Title order={3} size="h5" mb="md">
        {t('reports.netSales')}
      </Title>
      <BarChart
        summary={summary}
        labelEvery={by === 'month' && data.rows.length > 6 ? 2 : undefined}
        bars={data.rows.map((r) => ({
          key: r.firstDay,
          axis: labels.axis(r),
          valueNpr: r.netSalesNpr,
          detail: `${labels.full(r)} · ${billCount(r.bills)}`,
        }))}
      />
      <Text size="xs" c={hs('text2')} mt="sm">
        {summary}
      </Text>
    </Card>
  );

  return (
    <ReportFrame
      title={title}
      controls={
        <>
          {controls}
          {rowsControl}
        </>
      }
      query={query}
      view={view}
      chart={chart}
      excelHref={
        valid
          ? `${API_BASE}${getReportsSalesSummaryExportUrl({ ...params, language: i18n.language === 'ne' ? 'ne' : 'en' })}`
          : null
      }
      shopName={shopName}
      periodText={periodText}
      problem={problem}
    />
  );
}
