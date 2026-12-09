import {
  Button,
  Card,
  Group,
  Kbd,
  Select,
  Skeleton,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core';
import { useDebouncedValue, useHotkeys } from '@mantine/hooks';
import {
  IconCloudOff,
  IconLock,
  IconPlus,
  IconSearch,
  IconTruckDelivery,
} from '@tabler/icons-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useSuppliersList } from '@/api/hisabsar';
import type { PurchaseSummary } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { DateText } from '@/components/ui/DateText';
import { EmptyState } from '@/components/ui/EmptyState';
import { MoneyText } from '@/components/ui/MoneyText';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterButton } from '@/components/ui/RouterLinks';
import { formatMonth, isoDay, noonInNepal, recentMonths } from '@/lib/calendar';
import { usePreferences } from '@/lib/preferences';
import { useRememberedState } from '@/lib/remembered-filters';

import { usePurchasePages } from './api';
import { PurchaseDrawer } from './PurchaseDrawer';
import classes from './purchasing.module.css';

interface PurchasesScreenProps {
  /** The purchase open in the drawer (from the address, so it can be linked to). */
  openId: string | undefined;
  onOpen: (id: string | undefined) => void;
  canBuy: boolean;
}

/** Purchases (2C): every supplier bill entered, newest first. Open one to print labels or cancel. */
export function PurchasesScreen({ openId, onOpen, canBuy }: PurchasesScreenProps) {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader
        title={t('nav.purchases')}
        actions={
          canBuy && (
            <RouterButton to="/purchases/new" leftSection={<IconPlus size={18} stroke={1.75} />}>
              {t('purchases.new')}
            </RouterButton>
          )
        }
      />
      {canBuy ? (
        <Purchases onOpen={onOpen} />
      ) : (
        <EmptyState
          icon={IconLock}
          title={t('purchases.notAllowedTitle')}
          description={t('purchases.notAllowedBody')}
        />
      )}
      {canBuy && openId && (
        <PurchaseDrawer
          id={openId}
          onClose={() => {
            onOpen(undefined);
          }}
        />
      )}
    </>
  );
}

function Purchases({ onOpen }: { onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const { calendarDisplay, language, nepaliDigits } = usePreferences();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useRememberedState('purchases.search', '');
  const [debounced] = useDebouncedValue(search.trim(), 250);
  const [supplierId, setSupplierId] = useRememberedState<string | null>('purchases.supplier', null);
  const [period, setPeriod] = useRememberedState('purchases.period', 'all');
  useHotkeys([['/', () => searchRef.current?.focus()]]);

  const suppliers = useSuppliersList({ show: 'all', limit: 200 });
  const calendar = calendarDisplay === 'ad' ? 'ad' : 'bs';
  const months = recentMonths(new Date(), calendar, 12).map((month) => ({
    value: isoDay(month.first),
    label: formatMonth(month, calendar, { language, nepaliDigits }),
    last: isoDay(month.last),
  }));
  const chosen = months.find((m) => m.value === period);
  const pages = usePurchasePages({
    ...(debounced ? { search: debounced } : {}),
    ...(supplierId ? { supplierId } : {}),
    ...(chosen ? { firstDay: chosen.value, lastDay: chosen.last } : {}),
  });
  const purchases = pages.data?.pages.flatMap((p) => p.results) ?? [];
  const filtered = debounced !== '' || supplierId !== null || chosen !== undefined;

  return (
    <>
      <div className={classes.filters}>
        <TextInput
          ref={searchRef}
          className={classes.search}
          type="search"
          leftSection={<IconSearch size={18} stroke={1.75} />}
          rightSection={touch ? null : <Kbd size="xs">/</Kbd>}
          rightSectionPointerEvents="none"
          placeholder={t('purchases.search')}
          aria-label={t('purchases.search')}
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
          }}
          autoComplete="off"
        />
        <Select
          w={{ base: '100%', sm: '14rem' }}
          clearable
          searchable
          placeholder={t('purchases.allSuppliers')}
          aria-label={t('purchases.supplier')}
          data={(suppliers.data?.results ?? []).map((s) => ({ value: s.id, label: s.name }))}
          value={supplierId}
          onChange={setSupplierId}
        />
        <Select
          w={{ base: '100%', sm: '12rem' }}
          aria-label={t('purchases.period')}
          allowDeselect={false}
          data={[
            { value: 'all', label: t('purchases.allTime') },
            {
              group: t('purchases.months'),
              items: months.map(({ value, label }) => ({ value, label })),
            },
          ]}
          value={period}
          onChange={(value) => {
            setPeriod(value ?? 'all');
          }}
        />
      </div>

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
      ) : purchases.length === 0 ? (
        <Card>
          {filtered ? (
            <EmptyState
              icon={IconSearch}
              title={t('purchases.noResultsTitle')}
              description={t('purchases.noResultsBody')}
            />
          ) : (
            <EmptyState
              icon={IconTruckDelivery}
              title={t('purchases.emptyTitle')}
              description={t('purchases.emptyBody')}
              action={<RouterButton to="/purchases/new">{t('purchases.new')}</RouterButton>}
            />
          )}
        </Card>
      ) : (
        <Stack
          gap="md"
          aria-busy={pages.isPlaceholderData}
          className={pages.isPlaceholderData ? classes.stale : undefined}
        >
          <Card p={0}>
            <ul className={classes.list}>
              {purchases.map((purchase) => (
                <li key={purchase.id}>
                  <PurchaseRow
                    purchase={purchase}
                    onOpen={() => {
                      onOpen(purchase.id);
                    }}
                  />
                </li>
              ))}
            </ul>
          </Card>
          {pages.hasNextPage && (
            <Group justify="center">
              <Button
                variant="default"
                loading={pages.isFetchingNextPage}
                onClick={() => void pages.fetchNextPage()}
              >
                {t('purchases.loadMore')}
              </Button>
            </Group>
          )}
        </Stack>
      )}
    </>
  );
}

function PurchaseRow({ purchase, onOpen }: { purchase: PurchaseSummary; onOpen: () => void }) {
  const { t } = useTranslation();
  const cancelled = purchase.status === 'CANCELLED';
  return (
    <UnstyledButton className={classes.row} onClick={onOpen}>
      <span className={classes.rowMain}>
        <Text span fw={600} truncate>
          {purchase.supplierName}
        </Text>
        <Text span size="sm" c={hs('text2')} className={classes.details}>
          <span className="hs-num">{t('purchases.billNo', { number: purchase.refNo })}</span>
          {' · '}
          <DateText value={noonInNepal(purchase.billedOn)} inherit />
          {' · '}
          {t('purchases.pieces', { count: purchase.pieces })}
          {cancelled && (
            <Text span inherit fw={600} c={hs('dangerText')}>
              {' · '}
              {t('purchases.cancelled')}
            </Text>
          )}
        </Text>
      </span>
      <span className={classes.rowAmount}>
        <MoneyText
          value={purchase.totalNpr}
          {...(cancelled ? { td: 'line-through', c: hs('text2') } : { fw: 600 })}
        />
        {!cancelled && <PaidWord total={purchase.totalNpr} paid={purchase.paidNpr} />}
      </span>
    </UnstyledButton>
  );
}

interface PaidWordProps {
  total: number;
  paid: number;
  /** Take the size and colour around it, instead of the small grey of a list row. */
  inherit?: boolean;
}

/** "Paid", "Paid NPR 5,000" or "On credit": what was paid when the bill was entered. */
export function PaidWord({ total, paid, inherit = false }: PaidWordProps) {
  const { t } = useTranslation();
  return (
    <Text span {...(inherit ? { inherit: true } : { size: 'xs', c: hs('text2') })}>
      {paid >= total ? (
        t('purchases.paidAll')
      ) : paid === 0 ? (
        t('purchases.onCredit')
      ) : (
        <>
          {t('purchases.paidPart')} <MoneyText value={paid} inherit />
        </>
      )}
    </Text>
  );
}
