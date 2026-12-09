import { useTranslation } from 'react-i18next';

import { getReportsSlowMoversExportUrl, useReportsSlowMovers } from '@/api/hisabsar';
import type { SlowRow } from '@/api/model';
import { API_BASE } from '@/lib/api-client';
import { formatDate, noonInNepal } from '@/lib/calendar';
import { localName } from '@/lib/local-name';
import { usePreferences } from '@/lib/preferences';

import { designText, usePartsText } from './parts';
import type { ReportColumn } from '@/components/report/ReportTable';
import { ReportFrame, type ReportView } from '@/components/report/ReportFrame';
import type { ReportProps } from './reports';

/** R4: designs in stock that sold nothing for 30, 60 or 90 days, the longest unsold first. */
export function SlowMovers({ slowDays, slowDaysControl, shopName, todayText }: ReportProps) {
  const { t, i18n } = useTranslation();
  const { calendarDisplay, language, nepaliDigits } = usePreferences();
  const partsText = usePartsText();
  const query = useReportsSlowMovers(
    { days: slowDays },
    { query: { placeholderData: (previous) => previous } },
  );
  const day = (iso: string) =>
    formatDate(noonInNepal(iso), calendarDisplay, { language, nepaliDigits });

  const ne = i18n.language === 'ne';
  const sold = (r: SlowRow) =>
    r.lastSold
      ? t('reports.lastSold', { day: day(r.lastSold) })
      : t('reports.neverSold', { day: r.added ? day(r.added) : '' });
  const detail = (r: SlowRow) =>
    [
      [designText(r.code, (ne && r.categoryNe) || r.category), sold(r)].join(' · '),
      partsText(r.parts.map((p) => ({ ...p, count: p.onHand }))),
    ].join(' — ');

  const data = query.data;
  const showValue = data?.total.valueNpr !== null && data?.total.valueNpr !== undefined;
  const columns: ReportColumn<SlowRow>[] = [
    {
      key: 'onHand',
      label: t('reports.onHand'),
      kind: 'count',
      value: (r) => r.onHand,
      lead: true,
    },
    {
      key: 'days',
      label: t('reports.daysUnsold'),
      kind: 'count',
      value: (r) => r.days,
      noTotal: true,
    },
    ...(showValue
      ? [
          {
            key: 'value',
            label: t('reports.valueAtCost'),
            kind: 'money' as const,
            value: (r: SlowRow) => r.valueNpr ?? 0,
          },
        ]
      : []),
  ];
  const view: ReportView<SlowRow> | null = data
    ? {
        heading: t('reports.group_product'),
        rows: data.rows,
        total: data.total,
        rowKey: (r) => r.key,
        rowLabel: (r) => localName(r, i18n.language),
        rowDetail: detail,
        note: [t('reports.slowNote'), showValue ? t('reports.costValueNote') : '']
          .filter(Boolean)
          .join(' '),
        empty: data.rows.length === 0,
        emptyTitle: t('reports.slowEmptyTitle'),
        emptyBody: t('reports.slowEmptyBody'),
        columns,
      }
    : null;

  const calendar = calendarDisplay === 'ad' ? 'ad' : 'bs';
  return (
    <ReportFrame
      title={t('reports.slowMovers')}
      controls={slowDaysControl}
      query={query}
      view={view}
      excelHref={`${API_BASE}${getReportsSlowMoversExportUrl({ days: slowDays, calendar, language: ne ? 'ne' : 'en' })}`}
      shopName={shopName}
      periodText={t('reports.notSoldText', { count: slowDays, day: todayText })}
      problem={null}
    />
  );
}
