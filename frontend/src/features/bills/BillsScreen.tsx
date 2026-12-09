import {
  Button,
  Card,
  Group,
  Kbd,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { useDebouncedValue, useHotkeys } from '@mantine/hooks';
import { IconCloudOff, IconReceipt, IconSearch } from '@tabler/icons-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import type { SaleSummary } from '@/api/model';
import { hs } from '@/app/tokens';
import { DateText } from '@/components/ui/DateText';
import { useTouchMode } from '@/app/touch-mode';
import { EmptyState } from '@/components/ui/EmptyState';
import { MoneyText } from '@/components/ui/MoneyText';
import { PageHeader } from '@/components/ui/PageHeader';
import { formatMonth, formatTime, isoDay, nepalDateOf, recentMonths } from '@/lib/calendar';
import { usePreferences } from '@/lib/preferences';
import { useRememberedState } from '@/lib/remembered-filters';

import { useBillPages } from './api';
import { BillDrawer } from './BillDrawer';
import classes from './bills.module.css';

const METHODS = ['CASH', 'QR_STATIC'] as const;

interface BillsScreenProps {
  /** The bill that is open, from the address (so Back closes it). */
  openId: string | undefined;
  onOpen: (id: string | undefined) => void;
  canCancel: boolean;
  canReturn: boolean;
}

/** Bills: every bill the server has, newest first. Open one to read it or print a copy. */
export function BillsScreen({ openId, onOpen, canCancel, canReturn }: BillsScreenProps) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const { calendarDisplay, language, nepaliDigits } = usePreferences();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useRememberedState('bills.search', '');
  const [debounced] = useDebouncedValue(search.trim(), 250);
  const [period, setPeriod] = useRememberedState('bills.period', 'all');
  const [show, setShow] = useRememberedState<string>('bills.show', 'all');
  useHotkeys([['/', () => searchRef.current?.focus()]]);

  const now = new Date();
  const today = nepalDateOf(now);
  const calendar = calendarDisplay === 'ad' ? 'ad' : 'bs';
  const days = [
    { value: 'today', label: t('bills.today'), first: isoDay(today), last: isoDay(today) },
    {
      value: 'yesterday',
      label: t('bills.yesterday'),
      first: isoDay(today, -1),
      last: isoDay(today, -1),
    },
  ];
  const months = recentMonths(now, calendar, 12).map((month) => ({
    value: isoDay(month.first),
    label: formatMonth(month, calendar, { language, nepaliDigits }),
    first: isoDay(month.first),
    last: isoDay(month.last),
  }));
  const chosen = [...days, ...months].find((p) => p.value === period);
  const chosenMethod = METHODS.find((m) => m === show);
  const pages = useBillPages({
    ...(debounced ? { search: debounced } : {}),
    ...(chosen ? { firstDay: chosen.first, lastDay: chosen.last } : {}),
    ...(chosenMethod ? { method: chosenMethod } : {}),
    ...(show === 'cancelled' ? { status: 'CANCELLED' } : {}),
  });
  const bills = pages.data?.pages.flatMap((p) => p.results) ?? [];
  const filtered = debounced !== '' || chosen !== undefined || show !== 'all';

  const byDay = new Map<string, SaleSummary[]>();
  for (const bill of bills) {
    const day = isoDay(nepalDateOf(new Date(bill.billedAt)));
    byDay.set(day, [...(byDay.get(day) ?? []), bill]);
  }

  return (
    <>
      <PageHeader title={t('bills.title')} />
      <Group mb="md" gap="sm" wrap="wrap">
        <TextInput
          ref={searchRef}
          flex="1 1 18rem"
          leftSection={<IconSearch size={18} stroke={1.75} />}
          rightSection={touch ? null : <Kbd size="xs">/</Kbd>}
          placeholder={t('bills.search')}
          aria-label={t('bills.search')}
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
          }}
        />
        <Select
          w={{ base: '100%', sm: '14rem' }}
          aria-label={t('bills.period')}
          allowDeselect={false}
          data={[
            { value: 'all', label: t('bills.allTime') },
            ...days.map(({ value, label }) => ({ value, label })),
            {
              group: t('bills.months'),
              items: months.map(({ value, label }) => ({ value, label })),
            },
          ]}
          value={period}
          onChange={(value) => {
            setPeriod(value ?? 'all');
          }}
        />
        <SegmentedControl
          w={{ base: '100%', sm: 'auto' }}
          aria-label={t('bills.show')}
          data={[
            { value: 'all', label: t('bills.all') },
            ...METHODS.map((value) => ({ value, label: t(`bills.${value}`) })),
            { value: 'cancelled', label: t('bills.cancelled') },
          ]}
          value={show}
          onChange={setShow}
        />
      </Group>

      {pages.isPending ? (
        <Stack gap="sm" aria-busy>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} h="4rem" radius="lg" />
          ))}
        </Stack>
      ) : pages.isError ? (
        <Card>
          <EmptyState
            icon={IconCloudOff}
            title={t('routeError.title')}
            description={t('routeError.body')}
            action={
              <Button variant="default" onClick={() => void pages.refetch()}>
                {t('routeError.retry')}
              </Button>
            }
          />
        </Card>
      ) : bills.length === 0 ? (
        <Card>
          <EmptyState
            icon={filtered ? IconSearch : IconReceipt}
            title={filtered ? t('bills.noResultsTitle') : t('bills.emptyTitle')}
            description={filtered ? t('bills.noResultsBody') : t('bills.emptyBody')}
          />
        </Card>
      ) : (
        <Stack gap="lg">
          {[...byDay].map(([day, dayBills]) => {
            const name = days.find((d) => d.first === day)?.label;
            return (
              <section key={day}>
                <Title order={3} size="sm" mb="xs" c={hs('text2')}>
                  {name && `${name}, `}
                  <DateText value={dayBills[0]?.billedAt ?? now} inherit />
                </Title>
                <Card p={0}>
                  <ul className={classes.list}>
                    {dayBills.map((bill) => (
                      <li key={bill.id}>
                        <BillRow
                          bill={bill}
                          onOpen={() => {
                            onOpen(bill.id);
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                </Card>
              </section>
            );
          })}
          {pages.hasNextPage && (
            <Group justify="center">
              <Button
                variant="default"
                loading={pages.isFetchingNextPage}
                onClick={() => void pages.fetchNextPage()}
              >
                {t('products.loadMore')}
              </Button>
            </Group>
          )}
        </Stack>
      )}
      {openId && (
        <BillDrawer
          id={openId}
          canCancel={canCancel}
          canReturn={canReturn}
          onClose={() => {
            onOpen(undefined);
          }}
        />
      )}
    </>
  );
}

function BillRow({ bill, onOpen }: { bill: SaleSummary; onOpen: () => void }) {
  const { t } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const cancelled = bill.status === 'CANCELLED';
  const paid = bill.payments.map((p) => t(`bills.${p.method}`)).join(' + ');
  return (
    <UnstyledButton className={classes.row} onClick={onOpen}>
      <Text span fw={600} className="hs-num">
        {bill.billNo}
      </Text>
      <Text span size="sm" c={hs('text2')} className={classes.details}>
        {[
          formatTime(new Date(bill.billedAt), { nepaliDigits }),
          bill.customerName,
          t('sell.items', { count: bill.itemCount }),
          paid,
        ]
          .filter(Boolean)
          .join(' · ')}
        {bill.returnedNpr > 0 && (
          <Text span inherit fw={600} className={classes.returned}>
            {t('bills.returned')} <MoneyText value={bill.returnedNpr} inherit />
          </Text>
        )}
        {cancelled && (
          <Text span inherit fw={600} c={hs('dangerText')}>
            {' · '}
            {t('bills.cancelled')}
          </Text>
        )}
      </Text>
      <MoneyText
        value={bill.totalNpr}
        className={classes.total}
        {...(cancelled ? { td: 'line-through', c: hs('text2') } : { fw: 600 })}
      />
    </UnstyledButton>
  );
}
