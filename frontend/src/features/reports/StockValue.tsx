import { useTranslation } from 'react-i18next';

import { getReportsStockValueExportUrl, useReportsStockValue } from '@/api/hisabsar';
import type { StockRow } from '@/api/model';
import { API_BASE } from '@/lib/api-client';
import { localName } from '@/lib/local-name';
import { usePreferences } from '@/lib/preferences';

import { designText, usePartsText } from './parts';
import type { ReportColumn } from '@/components/report/ReportTable';
import { ReportFrame, type ReportView } from '@/components/report/ReportFrame';
import type { ReportProps } from './reports';

/** R5: today's stock at cost and at selling price, per design, size, colour or category. */
export function StockValue({ group, groupControl, shopName, todayText }: ReportProps) {
  const { t, i18n } = useTranslation();
  const { calendarDisplay } = usePreferences();
  const partsText = usePartsText();
  const query = useReportsStockValue(
    { group },
    // The last figures stay while the next ones load, but not another grouping's rows.
    {
      query: {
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
  const detail = (r: StockRow) =>
    [designText(r.code, r.category), partsText(r.parts.map((p) => ({ ...p, count: p.onHand })))]
      .filter(Boolean)
      .join(' — ');

  const data = query.data;
  const columns: ReportColumn<StockRow>[] = [
    { key: 'onHand', label: t('reports.onHand'), kind: 'count', value: (r) => r.onHand },
    {
      key: 'cost',
      label: t('reports.valueAtCost'),
      kind: 'money',
      value: (r) => r.costNpr,
      lead: true,
    },
    { key: 'price', label: t('reports.valueAtPrice'), kind: 'money', value: (r) => r.priceNpr },
    {
      key: 'share',
      label: t('reports.share'),
      kind: 'percent',
      value: (r) => r.sharePercent,
      from: 'sm',
    },
  ];
  const view: ReportView<StockRow> | null = data
    ? {
        heading: t(`reports.group_${group}`),
        rows: data.rows,
        total: data.total,
        rowKey: (r) => r.key || '—',
        rowLabel: (r) => (r.name ? localName(r, i18n.language) : none),
        rowDetail: group === 'product' ? detail : undefined,
        note: [
          t('reports.stockNote'),
          data.total.noCostQty > 0
            ? t('reports.noCostPieces', { count: data.total.noCostQty })
            : '',
        ]
          .filter(Boolean)
          .join(' '),
        empty: data.rows.length === 0,
        emptyTitle: t('reports.stockEmptyTitle'),
        emptyBody: t('reports.stockEmptyBody'),
        columns,
      }
    : null;

  const calendar = calendarDisplay === 'ad' ? 'ad' : 'bs';
  return (
    <ReportFrame
      title={t('reports.stockValue')}
      controls={groupControl}
      query={query}
      view={view}
      excelHref={`${API_BASE}${getReportsStockValueExportUrl({ group, calendar, language: i18n.language === 'ne' ? 'ne' : 'en' })}`}
      shopName={shopName}
      periodText={t('reports.asOn', { day: todayText })}
      problem={null}
    />
  );
}
