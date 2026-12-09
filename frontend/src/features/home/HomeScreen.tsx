import {
  Button,
  Card,
  Group,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import { keepPreviousData } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { IconCloudOff } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useReportsDashboard } from '@/api/hisabsar';
import type { Credit as CreditFigures, Dashboard } from '@/api/model';
import { hs } from '@/app/tokens';
import { EmptyState } from '@/components/ui/EmptyState';
import { MoneyText } from '@/components/ui/MoneyText';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterAnchor } from '@/components/ui/RouterLinks';
import { type Calendar, daysSince, formatDate, formatTime } from '@/lib/calendar';
import { localName } from '@/lib/local-name';
import { formatNpr } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import classes from './home.module.css';
import { Kpis } from './Kpis';
import { homePeriod, PERIOD_KEYS, PERIODS, type PeriodKey, WEEK_DAYS } from './periods';
import { RankList } from './RankList';
import { SalesTrend } from './SalesTrend';
import { useDigits } from '@/lib/use-digits';

const BUSY_HOURS = 5;
/** Home's slow movers: in stock, no sale for this many days (SLOW_DAYS in reports/selectors/home.py). */
const SLOW_DAYS = 30;

/** Home: the owner's figures for a period, what sells and what does not, and the latest bills. */
export function HomeScreen() {
  const { t } = useTranslation();
  const { calendarDisplay } = usePreferences();
  const [key, setKey] = useState<PeriodKey>('today');
  const periods = PERIODS.map((value) => ({
    value,
    label: t(`home.${value}`, { count: WEEK_DAYS }),
  }));
  const now = new Date();
  const calendar = calendarDisplay === 'ad' ? 'ad' : 'bs';
  const period = homePeriod(key, now, calendar);
  const query = useReportsDashboard(
    { firstDay: period.firstDay, lastDay: period.lastDay },
    // The previous figures stay while the next period loads: no flash of skeletons.
    { query: { placeholderData: keepPreviousData, refetchInterval: 60_000 } },
  );
  useHotkeys(
    PERIODS.map((p): [string, () => void] => [
      PERIOD_KEYS[p],
      () => {
        setKey(p);
      },
    ]),
  );

  return (
    <>
      <PageHeader title={t('nav.home')} />
      <SegmentedControl
        mb="md"
        visibleFrom="sm"
        aria-label={t('home.period')}
        data={periods}
        value={key}
        onChange={setKey}
      />
      <Select
        mb="md"
        hiddenFrom="sm"
        aria-label={t('home.period')}
        allowDeselect={false}
        data={periods}
        value={key}
        onChange={(value) => {
          if (value) setKey(value);
        }}
      />
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <Card>
          <EmptyState
            icon={IconCloudOff}
            title={t('routeError.title')}
            description={t('routeError.body')}
            action={
              <Button variant="default" onClick={() => void query.refetch()}>
                {t('routeError.retry')}
              </Button>
            }
          />
        </Card>
      ) : (
        <div
          aria-busy={query.isPlaceholderData}
          className={query.isPlaceholderData ? classes.stale : undefined}
        >
          <Kpis data={query.data} {...shownPeriod(query.data, now, calendar)} />
          <div className={classes.grid}>
            <SalesTrend points={query.data.trend} />
            <LatestBills data={query.data} />
          </div>
          <div className={classes.three}>
            <TopSelling data={query.data} />
            <WhatSells data={query.data} />
            <BusyHours data={query.data} />
          </div>
          <div className={query.data.credit ? classes.three : `${classes.three} ${classes.two}`}>
            <RunningLow data={query.data} />
            <NotSelling data={query.data} />
            {query.data.credit && <Credit credit={query.data.credit} />}
          </div>
        </div>
      )}
    </>
  );
}

/**
 * The period of the figures on screen. While the next period loads, the last figures stay (dimmed),
 * and their comparison must still name their own period, not the one being loaded.
 */
function shownPeriod(data: Dashboard, now: Date, calendar: Calendar) {
  const found = PERIODS.find((p) => {
    const candidate = homePeriod(p, now, calendar);
    return candidate.firstDay === data.firstDay && candidate.lastDay === data.lastDay;
  });
  const days = Math.round((Date.parse(data.lastDay) - Date.parse(data.firstDay)) / 86_400_000) + 1;
  return { period: found ?? 'week', days };
}

function Loading() {
  return (
    <Stack gap="md" aria-busy>
      <div className={classes.kpis}>
        <Skeleton h="9rem" radius="lg" className={classes.hero} />
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} h="6rem" radius="lg" />
        ))}
      </div>
      <Skeleton h="18rem" radius="lg" />
    </Stack>
  );
}

function Panel({
  title,
  help,
  children,
}: {
  title: string;
  help?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <Card padding="lg">
      <Title order={2} size="h5" mb={help ? 2 : 'sm'}>
        {title}
      </Title>
      {help && (
        <Text size="xs" c={hs('text2')} mb="sm">
          {help}
        </Text>
      )}
      {children}
    </Card>
  );
}

function Quiet({ children }: { children: React.ReactNode }) {
  return (
    <Text size="sm" c={hs('text2')} py="sm">
      {children}
    </Text>
  );
}

function variantDetail(item: { size: string; colour: string; code: string }): string {
  return [item.size, item.colour, item.code].filter(Boolean).join(' · ');
}

function TopSelling({ data }: { data: Dashboard }) {
  const { t } = useTranslation();
  const { language, nepaliDigits } = usePreferences();
  const digits = useDigits();
  return (
    <Panel title={t('home.bestSellers')}>
      {data.bestSellers.length === 0 ? (
        <Quiet>{t('home.bestSellersEmpty')}</Quiet>
      ) : (
        <RankList
          label={t('home.bestSellers')}
          items={data.bestSellers.map((s) => ({
            key: s.variantId,
            name: (
              <RouterAnchor
                to="/products/$productId"
                params={{ productId: s.productId }}
                c={hs('text')}
                inherit
              >
                {localName(s, language)}
              </RouterAnchor>
            ),
            detail: `${variantDetail(s)} · ${formatNpr(s.salesNpr, { nepaliDigits })}`,
            figure: digits(t('home.sold', { count: s.qty })),
            value: s.qty,
          }))}
        />
      )}
    </Panel>
  );
}

type GroupKind = 'categories' | 'sizes' | 'colours';

function WhatSells({ data }: { data: Dashboard }) {
  const { t } = useTranslation();
  const { language, nepaliDigits } = usePreferences();
  const digits = useDigits();
  const [kind, setKind] = useState<GroupKind>('categories');
  const groups = data[kind];
  const empty = data.categories.length === 0;
  return (
    <Panel title={t('home.whatSells')}>
      {empty ? (
        <Quiet>{t('home.whatSellsEmpty')}</Quiet>
      ) : (
        <>
          <SegmentedControl
            size="xs"
            fullWidth
            mb="xs"
            aria-label={t('home.whatSells')}
            data={(['categories', 'sizes', 'colours'] as const).map((value) => ({
              value,
              label: t(`home.${value}`),
            }))}
            value={kind}
            onChange={(value) => {
              setKind(value);
            }}
          />
          <RankList
            label={t(`home.${kind}`)}
            items={groups.map((g) => ({
              key: g.name || '-',
              name: g.name ? localName(g, language) : t('home.noCategory'),
              detail: formatNpr(g.salesNpr, { nepaliDigits }),
              figure: digits(t('home.sold', { count: g.qty })),
              value: g.qty,
            }))}
          />
        </>
      )}
    </Panel>
  );
}

function BusyHours({ data }: { data: Dashboard }) {
  const { t } = useTranslation();
  const { nepaliDigits } = usePreferences();
  const digits = useDigits();
  const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;
  const busiest = [...data.hours]
    .sort((a, b) => b.bills - a.bills || b.salesNpr - a.salesNpr || a.hour - b.hour)
    .slice(0, BUSY_HOURS);
  return (
    <Panel title={t('home.hours')}>
      {busiest.length === 0 ? (
        <Quiet>{t('home.hoursEmpty')}</Quiet>
      ) : (
        <RankList
          label={t('home.hours')}
          items={busiest.map((h) => ({
            key: String(h.hour),
            name: digits(t('home.hourRange', { from: hour(h.hour), to: hour((h.hour + 1) % 24) })),
            detail: formatNpr(h.salesNpr, { nepaliDigits }),
            figure: digits(t('home.billCount', { count: h.bills })),
            value: h.bills,
          }))}
        />
      )}
    </Panel>
  );
}

function RunningLow({ data }: { data: Dashboard }) {
  const { t } = useTranslation();
  const { language, nepaliDigits } = usePreferences();
  const digits = useDigits();
  const more = data.lowStockCount - data.lowStock.length;
  const value = data.stock.valueNpr;
  return (
    <Panel
      title={t('home.lowStock')}
      help={`${t('home.stock')}: ${digits(t('home.pieces', { count: data.stock.units }))}${
        value === null
          ? ''
          : ` · ${t('home.stockValue', { amount: formatNpr(value, { nepaliDigits }) })}`
      }`}
    >
      {data.lowStock.length === 0 ? (
        <Quiet>{t('home.lowStockEmpty')}</Quiet>
      ) : (
        <ul className={classes.list} aria-label={t('home.lowStock')}>
          {data.lowStock.map((item) => (
            <li key={item.variantId} className={classes.rank}>
              <div className={classes.name}>
                <RouterAnchor
                  to="/products/$productId"
                  params={{ productId: item.productId }}
                  size="sm"
                  fw={600}
                  c={hs('text')}
                >
                  {localName(item, language)}
                </RouterAnchor>
                <Text size="xs" c={hs('text2')}>
                  {variantDetail(item)}
                </Text>
              </div>
              <Text
                size="sm"
                fw={600}
                ta="right"
                className="hs-num"
                c={item.onHand <= 0 ? hs('dangerText') : hs('warningText')}
              >
                {item.onHand <= 0 ? t('home.out') : digits(t('home.left', { count: item.onHand }))}
              </Text>
            </li>
          ))}
        </ul>
      )}
      {more > 0 && (
        <Text size="xs" c={hs('text2')} mt="xs">
          {digits(t('home.more', { count: more }))}
        </Text>
      )}
    </Panel>
  );
}

function NotSelling({ data }: { data: Dashboard }) {
  const { t } = useTranslation();
  const { language } = usePreferences();
  const digits = useDigits();
  const more = data.slowMoverCount - data.slowMovers.length;
  return (
    <Panel title={t('home.slowMovers')} help={t('home.slowMoversHelp', { days: SLOW_DAYS })}>
      {data.slowMovers.length === 0 ? (
        <Quiet>{t('home.slowMoversEmpty', { days: SLOW_DAYS })}</Quiet>
      ) : (
        <RankList
          label={t('home.slowMovers')}
          items={data.slowMovers.map((s) => ({
            key: s.productId,
            name: (
              <RouterAnchor
                to="/products/$productId"
                params={{ productId: s.productId }}
                c={hs('text')}
                inherit
              >
                {localName(s, language)}
              </RouterAnchor>
            ),
            detail: s.code,
            figure: digits(t('home.inStock', { count: s.onHand })),
            value: s.onHand,
          }))}
        />
      )}
      {more > 0 && (
        <Text size="xs" c={hs('text2')} mt="xs">
          {digits(t('home.more', { count: more }))}
        </Text>
      )}
    </Panel>
  );
}

/** What customers owe (2D): the whole of it, what is overdue, and what came back in the period. */
function Credit({ credit }: { credit: CreditFigures }) {
  const { t } = useTranslation();
  const digits = useDigits();
  const nothing = credit.owedNpr === 0 && credit.receivedNpr === 0;
  return (
    <Panel
      title={t('home.credit')}
      help={
        credit.customersOwing > 0
          ? digits(t('home.creditHelp', { count: credit.customersOwing }))
          : undefined
      }
    >
      {nothing ? (
        <Quiet>{t('home.creditNone')}</Quiet>
      ) : (
        <>
          <Text size="sm" c={hs('text2')}>
            {t('home.owed')}
          </Text>
          <MoneyText value={credit.owedNpr} className={classes.kpi} c={hs('text')} />
          <div className={classes.split}>
            <Text span size="sm" c={hs('text2')}>
              {t('home.overdue')}
            </Text>
            <MoneyText
              value={credit.overdueNpr}
              size="sm"
              fw={600}
              c={credit.overdueNpr > 0 ? hs('dangerText') : hs('text')}
            />
          </div>
          <div className={classes.split}>
            <Text span size="sm" c={hs('text2')}>
              {t('home.creditReceived')}
            </Text>
            <MoneyText value={credit.receivedNpr} size="sm" fw={600} c={hs('text')} />
          </div>
        </>
      )}
      {credit.owedNpr > 0 && (
        <Group justify="flex-end" mt="sm">
          <RouterAnchor
            to="/customers"
            search={{ show: credit.overdueNpr > 0 ? 'overdue' : 'owes' }}
            size="sm"
            c={hs('primaryText')}
            fw={600}
          >
            {credit.overdueNpr > 0 ? t('home.seeOverdue') : t('home.seeOwing')}
          </RouterAnchor>
        </Group>
      )}
    </Panel>
  );
}

function LatestBills({ data }: { data: Dashboard }) {
  const { t } = useTranslation();
  const { calendarDisplay, language, nepaliDigits } = usePreferences();
  const digits = useDigits();
  const methodName = (method: string) =>
    method === 'CASH' ? t('bills.CASH') : method === 'QR_STATIC' ? t('bills.QR_STATIC') : method;
  return (
    <Panel title={t('home.recentBills')}>
      {data.recentBills.length === 0 ? (
        <Quiet>{t('home.recentEmpty')}</Quiet>
      ) : (
        <ul className={classes.list} aria-label={t('home.recentBills')}>
          {data.recentBills.map((bill) => {
            const at = new Date(bill.billedAt);
            const when =
              daysSince(at) === 0
                ? formatTime(at)
                : `${formatDate(at, calendarDisplay, { language, nepaliDigits })}, ${formatTime(at)}`;
            const cancelled = bill.status === 'CANCELLED';
            return (
              <li key={bill.id}>
                <Link to="/bills" search={{ bill: bill.id }} className={classes.billRow}>
                  <div className={classes.name}>
                    <Text size="sm" fw={600} c={hs('text')} className={`hs-num ${classes.billNo}`}>
                      {bill.billNo}
                    </Text>
                    <Text size="xs" c={hs('text2')}>
                      {digits(when)}
                      {bill.methods.length > 0 &&
                        ` · ${bill.methods.map((m) => methodName(m)).join(' + ')}`}
                      {cancelled && ` · ${t('bills.cancelled')}`}
                    </Text>
                  </div>
                  <MoneyText
                    value={bill.totalNpr}
                    size="sm"
                    fw={600}
                    c={cancelled ? hs('text3') : hs('text')}
                    td={cancelled ? 'line-through' : undefined}
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Group justify="flex-end" mt="sm">
        <RouterAnchor to="/bills" size="sm" c={hs('primaryText')} fw={600}>
          {t('home.allBills')}
        </RouterAnchor>
      </Group>
    </Panel>
  );
}
