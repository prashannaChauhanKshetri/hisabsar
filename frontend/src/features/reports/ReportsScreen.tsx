import { Input, NavLink, SegmentedControl, Select, Stack, Text, Title } from '@mantine/core';
import {
  IconChartBar,
  IconCoins,
  IconHourglass,
  IconLock,
  IconPackages,
  IconShirt,
  IconTruckDelivery,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { DayInput } from '@/components/ui/DayInput';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { formatDate, noonInNepal } from '@/lib/calendar';
import { toNepaliDigits } from '@/lib/digits';
import { usePreferences } from '@/lib/preferences';

import { ItemsSold } from './ItemsSold';
import { PaymentMethods } from './PaymentMethods';
import { PurchasesBySupplier } from './PurchasesBySupplier';
import { defaultBy, PRESETS, periodProblem, presetDays } from './periods';
import {
  GROUPS,
  REPORTS,
  type ReportKey,
  type ReportProps,
  type ReportSearch,
  SLOW_DAYS,
} from './reports';
import classes from './reports.module.css';
import { SalesSummary } from './SalesSummary';
import { SlowMovers } from './SlowMovers';
import { StockValue } from './StockValue';

const REPORT_INFO = {
  'sales-summary': {
    icon: IconChartBar,
    name: 'reports.salesSummary',
    help: 'reports.salesSummaryHelp',
  },
  items: { icon: IconShirt, name: 'reports.items', help: 'reports.itemsHelp' },
  payments: { icon: IconCoins, name: 'reports.payments', help: 'reports.paymentsHelp' },
  'slow-movers': {
    icon: IconHourglass,
    name: 'reports.slowMovers',
    help: 'reports.slowMoversHelp',
  },
  'stock-value': {
    icon: IconPackages,
    name: 'reports.stockValue',
    help: 'reports.stockValueHelp',
  },
  purchases: {
    icon: IconTruckDelivery,
    name: 'reports.purchases',
    help: 'reports.purchasesHelp',
  },
} as const satisfies Record<ReportKey, { icon: typeof IconChartBar; name: string; help: string }>;

interface ReportsScreenProps {
  canView: boolean;
  /** Cost columns, and the stock value report. */
  canSeeCost: boolean;
  shopName: string;
  search: ReportSearch;
  onSearch: (next: ReportSearch) => void;
}

/** Reports (2E): the figures behind Home, line by line, for a chosen period, to Excel or paper. */
export function ReportsScreen({
  canView,
  canSeeCost,
  shopName,
  search,
  onSearch,
}: ReportsScreenProps) {
  const { t } = useTranslation();
  if (!canView) {
    return (
      <>
        <PageHeader title={t('nav.reports')} />
        <EmptyState
          icon={IconLock}
          title={t('reports.notAllowedTitle')}
          description={t('reports.notAllowedBody')}
        />
      </>
    );
  }
  return (
    <Reports canSeeCost={canSeeCost} shopName={shopName} search={search} onSearch={onSearch} />
  );
}

function Reports({ canSeeCost, shopName, search, onSearch }: Omit<ReportsScreenProps, 'canView'>) {
  const { t } = useTranslation();
  const { calendarDisplay, language, nepaliDigits } = usePreferences();
  const calendar = calendarDisplay === 'ad' ? 'ad' : 'bs';
  const now = new Date();
  // Stock value and purchases are cost prices: not listed for those who may not see them.
  const reports = REPORTS.filter(
    (key) => (key !== 'stock-value' && key !== 'purchases') || canSeeCost,
  );
  const report = search.report && reports.includes(search.report) ? search.report : 'sales-summary';
  const preset = search.period ?? 'month';
  const today = presetDays('today', now, calendar);
  const days =
    preset === 'custom'
      ? { firstDay: search.from ?? today.firstDay, lastDay: search.to ?? today.lastDay }
      : presetDays(preset, now, calendar);
  const problem = periodProblem(days, now);
  const by = search.by ?? defaultBy(preset);
  const day = (iso: string) =>
    formatDate(noonInNepal(iso), calendarDisplay, { language, nepaliDigits });
  const periodText =
    days.firstDay === days.lastDay
      ? day(days.firstDay)
      : t('reports.periodText', { first: day(days.firstDay), last: day(days.lastDay) });

  const presets = PRESETS.map((value) => ({ value, label: t(`reports.preset_${value}`) }));
  const controls = (
    <>
      <Select
        className={classes.preset}
        label={t('reports.period')}
        allowDeselect={false}
        data={presets}
        value={preset}
        onChange={(value) => {
          if (!value) return;
          // A custom period starts from the days on screen, to be changed from there.
          onSearch({
            ...search,
            period: value,
            by: undefined,
            from: value === 'custom' ? days.firstDay : undefined,
            to: value === 'custom' ? days.lastDay : undefined,
          });
        }}
      />
      {preset === 'custom' && (
        <>
          <DayInput
            label={t('reports.from')}
            value={days.firstDay}
            onChange={(from) => {
              onSearch({ ...search, from });
            }}
          />
          <DayInput
            label={t('reports.to')}
            value={days.lastDay}
            onChange={(to) => {
              onSearch({ ...search, to });
            }}
          />
        </>
      )}
    </>
  );

  const rowsControl = (
    <Input.Wrapper label={t('reports.rows')} className={classes.rows}>
      <SegmentedControl
        fullWidth
        aria-label={t('reports.rows')}
        data={[
          { value: 'day', label: t('reports.byDay') },
          { value: 'month', label: t('reports.byMonth') },
        ]}
        value={by}
        onChange={(value) => {
          onSearch({ ...search, by: value });
        }}
      />
    </Input.Wrapper>
  );
  const group = search.group ?? 'product';
  const groupControl = (
    <Input.Wrapper label={t('reports.groupBy')} className={classes.group}>
      <SegmentedControl
        fullWidth
        aria-label={t('reports.groupBy')}
        data={GROUPS.map((value) => ({ value, label: t(`reports.group_${value}`) }))}
        value={group}
        onChange={(value) => {
          onSearch({ ...search, group: value });
        }}
      />
    </Input.Wrapper>
  );

  const slowDays = search.days ?? 30;
  const slowDaysControl = (
    <Input.Wrapper label={t('reports.notSoldFor')} className={classes.rows}>
      <SegmentedControl
        fullWidth
        aria-label={t('reports.notSoldFor')}
        data={SLOW_DAYS.map((value) => {
          const label = t('reports.daysCount', { count: value });
          return { value: String(value), label: nepaliDigits ? toNepaliDigits(label) : label };
        })}
        value={String(slowDays)}
        onChange={(value) => {
          onSearch({ ...search, days: SLOW_DAYS.find((d) => String(d) === value) });
        }}
      />
    </Input.Wrapper>
  );

  const props: ReportProps = {
    days,
    by,
    valid: problem === null,
    problem: problem && t(`reports.period_${problem}`),
    controls,
    rowsControl,
    group,
    groupControl,
    slowDays,
    slowDaysControl,
    canSeeCost,
    shopName,
    periodText,
    todayText: day(today.firstDay),
  };
  const info = REPORT_INFO[report];
  const choose = (next: ReportKey) => {
    onSearch({ ...search, report: next });
  };

  return (
    <>
      <PageHeader title={t('nav.reports')} />
      <div className={classes.layout}>
        <nav aria-label={t('reports.report')}>
          <Select
            hiddenFrom="xl"
            className={classes.reportSelect}
            label={t('reports.report')}
            allowDeselect={false}
            data={reports.map((key) => ({ value: key, label: t(REPORT_INFO[key].name) }))}
            value={report}
            onChange={(value) => {
              if (value) choose(value);
            }}
          />
          <ul className={classes.nav}>
            {reports.map((key) => {
              const { icon: Icon, name } = REPORT_INFO[key];
              return (
                <li key={key}>
                  <NavLink
                    component="button"
                    type="button"
                    className={classes.navLink}
                    active={key === report}
                    aria-current={key === report ? 'page' : undefined}
                    label={t(name)}
                    leftSection={<Icon size={18} stroke={1.75} />}
                    onClick={() => {
                      choose(key);
                    }}
                  />
                </li>
              );
            })}
          </ul>
        </nav>
        <section aria-labelledby="report-title">
          <Stack gap={2} mb="md">
            <Title order={2} size="h4" id="report-title" className={classes.reportTitle}>
              {t(info.name)}
            </Title>
            <Text size="sm" c={hs('text2')}>
              {t(info.help)}
            </Text>
          </Stack>
          {report === 'sales-summary' && <SalesSummary {...props} />}
          {report === 'items' && <ItemsSold {...props} />}
          {report === 'payments' && <PaymentMethods {...props} />}
          {report === 'slow-movers' && <SlowMovers {...props} />}
          {report === 'stock-value' && <StockValue {...props} />}
          {report === 'purchases' && <PurchasesBySupplier {...props} />}
        </section>
      </div>
    </>
  );
}
