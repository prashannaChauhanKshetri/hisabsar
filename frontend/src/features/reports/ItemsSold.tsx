import { useTranslation } from 'react-i18next';

import { getReportsItemsExportUrl, useReportsItems } from '@/api/hisabsar';
import type { ItemsRow } from '@/api/model';
import { API_BASE } from '@/lib/api-client';
import { localName } from '@/lib/local-name';
import { usePreferences } from '@/lib/preferences';

import { designText, usePartsText } from './parts';
import type { ReportColumn } from '@/components/report/ReportTable';
import { ReportFrame, type ReportView } from '@/components/report/ReportFrame';
import type { ReportProps } from './reports';

/** R2: pieces and net sales per design, size, colour or category, most sales first. */
export function ItemsSold({
  days,
  valid,
  problem,
  controls,
  group,
  groupControl,
  shopName,
  periodText,
}: ReportProps) {
  const { t, i18n } = useTranslation();
  const { calendarDisplay } = usePreferences();
  const partsText = usePartsText();
  const query = useReportsItems(
    { ...days, group },
    // The last figures stay while the next period loads, but not another grouping's rows.
    {
      query: {
        enabled: valid,
        placeholderData: (previous, previousQuery) =>
          (previousQuery?.queryKey[1] as { group?: string } | undefined)?.group === group
            ? previous
            : undefined,
      },
    },
  );

  const none = {
    product: '',
    size: t('reports.noSize'),
    colour: t('reports.noColour'),
    category: t('reports.noCategory'),
  }[group];
  const name = (r: ItemsRow) => (r.name ? localName(r, i18n.language) : none);
  const detail = (r: ItemsRow) =>
    [designText(r.code, r.category), partsText(r.parts.map((p) => ({ ...p, count: p.qty })))]
      .filter(Boolean)
      .join(' — ');

  const data = query.data;
  const showProfit = data?.total.profitNpr !== null && data?.total.profitNpr !== undefined;
  const columns: ReportColumn<ItemsRow>[] = [
    {
      key: 'sold',
      label: t('reports.piecesSold'),
      kind: 'count',
      value: (r) => r.soldQty,
      from: 'xl',
    },
    {
      key: 'back',
      label: t('reports.piecesBack'),
      kind: 'count',
      value: (r) => r.backQty,
      from: 'xl',
    },
    { key: 'qty', label: t('reports.netPieces'), kind: 'count', value: (r) => r.qty },
    {
      key: 'sales',
      label: t('reports.netSales'),
      kind: 'money',
      value: (r) => r.salesNpr,
      lead: true,
    },
    { key: 'share', label: t('reports.share'), kind: 'percent', value: (r) => r.sharePercent },
    ...(showProfit
      ? [
          {
            key: 'profit',
            label: t('reports.profit'),
            kind: 'money' as const,
            value: (r: ItemsRow) => r.profitNpr ?? 0,
            from: 'sm' as const,
          },
        ]
      : []),
  ];
  const view: ReportView<ItemsRow> | null = data
    ? {
        heading: t(`reports.group_${group}`),
        rows: data.rows,
        total: data.total,
        rowKey: (r) => r.key || '—',
        rowLabel: name,
        rowDetail: group === 'product' ? detail : undefined,
        note: [t('reports.itemsNote'), showProfit ? t('reports.profitNote') : '']
          .filter(Boolean)
          .join(' '),
        empty: data.rows.length === 0,
        columns,
      }
    : null;

  const calendar = calendarDisplay === 'ad' ? 'ad' : 'bs';
  return (
    <ReportFrame
      title={t('reports.items')}
      controls={
        <>
          {controls}
          {groupControl}
        </>
      }
      query={query}
      view={view}
      excelHref={
        valid
          ? `${API_BASE}${getReportsItemsExportUrl({ ...days, group, calendar, language: i18n.language === 'ne' ? 'ne' : 'en' })}`
          : null
      }
      shopName={shopName}
      periodText={periodText}
      problem={problem}
    />
  );
}
