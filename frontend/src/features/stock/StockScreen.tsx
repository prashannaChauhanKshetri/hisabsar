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
} from '@mantine/core';
import { useDebouncedValue, useHotkeys } from '@mantine/hooks';
import {
  IconAlertTriangle,
  IconClipboardCheck,
  IconCloudOff,
  IconLock,
  IconPackages,
  IconSearch,
} from '@tabler/icons-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useCategoriesList, useStockSummary } from '@/api/hisabsar';
import { StockListShow, type StockSummary } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { EmptyState } from '@/components/ui/EmptyState';
import { MoneyText } from '@/components/ui/MoneyText';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterButton } from '@/components/ui/RouterLinks';
import { toNepaliDigits } from '@/lib/digits';
import { localName } from '@/lib/local-name';
import { usePreferences } from '@/lib/preferences';

import { useStockPages } from './api';
import { StockList } from './StockList';
import classes from './stock.module.css';
import { useDigits } from '@/lib/use-digits';
import { useRememberedState } from '@/lib/remembered-filters';

export interface StockPermissions {
  /** catalog.view: the list itself. */
  canView: boolean;
  /** stock.adjust */
  canAdjust: boolean;
  /** stock.count */
  canCount: boolean;
}

type Show = StockListShow;
const SHOWS = Object.values(StockListShow);

/** Stock (2B): what is on hand for every size and colour, with corrections and counts. */
export function StockScreen({ canView, canAdjust, canCount }: StockPermissions) {
  const { t } = useTranslation();
  const countButton = canCount && (
    <RouterButton to="/stock/count" leftSection={<IconClipboardCheck size={18} stroke={1.75} />}>
      {t('stock.count')}
    </RouterButton>
  );
  return (
    <>
      <PageHeader title={t('nav.stock')} actions={canView && countButton} />
      {canView ? (
        <Stock canAdjust={canAdjust} />
      ) : (
        <EmptyState
          icon={IconLock}
          title={t('stock.notAllowedTitle')}
          description={t('stock.notAllowedBody')}
        />
      )}
    </>
  );
}

function Stock({ canAdjust }: Pick<StockPermissions, 'canAdjust'>) {
  const digits = useDigits();
  const { t, i18n } = useTranslation();
  const touch = useTouchMode();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useRememberedState('stock.search', '');
  const [debounced] = useDebouncedValue(search.trim(), 250);
  const [categoryId, setCategoryId] = useRememberedState<string | null>('stock.category', null);
  const [show, setShow] = useRememberedState<Show>('stock.show', 'all');
  const categories = useCategoriesList();
  const summary = useStockSummary();
  const pages = useStockPages({
    show,
    ...(debounced ? { search: debounced } : {}),
    ...(categoryId ? { categoryId } : {}),
  });
  const items = pages.data?.pages.flatMap((p) => p.results) ?? [];
  const total = pages.data?.pages[0]?.count ?? 0;
  useHotkeys([['/', () => searchRef.current?.focus()]]);

  const countOf = (s: Show) => {
    if (!summary.data) return null;
    return s === 'all' ? summary.data.items : summary.data[s];
  };
  const showLabel = (s: Show) => t(s === 'all' ? 'stock.all' : `stock.${s}`);
  const filtered = Boolean(debounced || categoryId);

  return (
    <>
      <Summary
        summary={summary.data}
        onBelow={() => {
          setShow('below');
        }}
      />

      <div className={classes.filters}>
        <TextInput
          ref={searchRef}
          className={classes.search}
          type="search"
          leftSection={<IconSearch size={18} stroke={1.75} />}
          rightSection={touch ? null : <Kbd size="xs">/</Kbd>}
          rightSectionPointerEvents="none"
          placeholder={t('stock.search')}
          aria-label={t('stock.search')}
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
          }}
          autoComplete="off"
        />
        <Select
          w="14rem"
          clearable
          placeholder={t('stock.allCategories')}
          aria-label={t('stock.category')}
          data={(categories.data ?? []).map((c) => ({
            value: c.id,
            label: localName({ name: c.name, nameNe: c.nameNe ?? '' }, i18n.language),
          }))}
          value={categoryId}
          onChange={setCategoryId}
        />
        <SegmentedControl
          visibleFrom="sm"
          aria-label={t('stock.show')}
          data={SHOWS.map((s) => ({
            value: s,
            label: (
              <span>
                {showLabel(s)}
                {countOf(s) != null && (
                  <span className={`${classes.filterCount} hs-num`}>{digits(countOf(s) ?? 0)}</span>
                )}
              </span>
            ),
          }))}
          value={show}
          onChange={(value) => {
            setShow(value);
          }}
        />
        <Select
          hiddenFrom="sm"
          w="100%"
          aria-label={t('stock.show')}
          allowDeselect={false}
          data={SHOWS.map((s) => ({
            value: s,
            label:
              countOf(s) == null ? showLabel(s) : `${showLabel(s)} (${digits(countOf(s) ?? 0)})`,
          }))}
          value={show}
          onChange={(value) => {
            if (value) setShow(value);
          }}
        />
      </div>

      {show === 'below' && items.length > 0 && (
        <Group gap="xs" mb="md" wrap="nowrap" align="flex-start">
          <IconAlertTriangle size={18} stroke={1.75} color={hs('dangerText')} aria-hidden />
          <Text size="sm" c={hs('text2')}>
            {t('stock.belowHelp')}
          </Text>
        </Group>
      )}

      {pages.isPending ? (
        <Stack gap="sm" aria-busy>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} h="9rem" radius="lg" />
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
      ) : items.length === 0 ? (
        <Card>
          <Empty show={show} filtered={filtered} />
        </Card>
      ) : (
        <Stack
          gap="sm"
          aria-busy={pages.isPlaceholderData}
          className={pages.isPlaceholderData ? classes.stale : undefined}
        >
          <StockList items={items} canAdjust={canAdjust} />
          <Group justify="center" mt="sm" gap="md">
            <Text size="sm" c={hs('text2')} className="hs-num">
              {t('stock.shown', { shown: items.length, count: total })}
            </Text>
            {pages.hasNextPage && (
              <Button
                variant="default"
                loading={pages.isFetchingNextPage}
                onClick={() => void pages.fetchNextPage()}
              >
                {t('stock.loadMore')}
              </Button>
            )}
          </Group>
        </Stack>
      )}
    </>
  );
}

/** Pieces, value at cost, running low and below zero. Below zero opens that list. */
function Summary({ summary, onBelow }: { summary: StockSummary | undefined; onBelow: () => void }) {
  const { t } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const digits = (n: number) => (nepaliDigits ? toNepaliDigits(String(n)) : String(n));
  if (!summary) {
    return (
      <div className={classes.summary} aria-busy>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} h="5.5rem" radius="lg" />
        ))}
      </div>
    );
  }
  return (
    <div className={classes.summary}>
      <Card padding="lg">
        <Text size="sm" c={hs('text2')}>
          {t('stock.pieces')}
        </Text>
        <Text className={`${classes.figure} hs-num`}>{digits(summary.units)}</Text>
        <Text size="xs" c={hs('text2')}>
          {t('stock.piecesIn', { count: summary.items })}
        </Text>
      </Card>
      {summary.valueNpr != null && (
        <Card padding="lg">
          <Text size="sm" c={hs('text2')}>
            {t('stock.value')}
          </Text>
          <MoneyText value={summary.valueNpr} className={classes.figure} />
          <Text size="xs" c={hs('text2')}>
            {t('stock.valueHelp')}
          </Text>
        </Card>
      )}
      <Card padding="lg">
        <Text size="sm" c={hs('text2')}>
          {t('stock.low')}
        </Text>
        <Text className={`${classes.figure} hs-num`}>{digits(summary.low)}</Text>
        <Text size="xs" c={hs('text2')}>
          {t('stock.out')}: <span className="hs-num">{digits(summary.out)}</span>
        </Text>
      </Card>
      {summary.below > 0 ? (
        <Card
          padding="lg"
          component="button"
          type="button"
          className={classes.tileButton}
          onClick={onBelow}
        >
          <Group gap={6} wrap="nowrap">
            <IconAlertTriangle size={16} stroke={1.75} color={hs('dangerText')} aria-hidden />
            <Text size="sm" c={hs('dangerText')} fw={600}>
              {t('stock.below')}
            </Text>
          </Group>
          <Text className={`${classes.figure} hs-num`}>{digits(summary.below)}</Text>
        </Card>
      ) : (
        <Card padding="lg">
          <Text size="sm" c={hs('text2')}>
            {t('stock.below')}
          </Text>
          <Text className={`${classes.figure} hs-num`}>{digits(0)}</Text>
        </Card>
      )}
    </div>
  );
}

function Empty({ show, filtered }: { show: Show; filtered: boolean }) {
  const { t } = useTranslation();
  if (filtered) {
    return (
      <EmptyState
        icon={IconSearch}
        title={t('stock.noResultsTitle')}
        description={t('stock.noResultsBody')}
      />
    );
  }
  if (show === 'all') {
    return (
      <EmptyState
        icon={IconPackages}
        title={t('stock.emptyTitle')}
        description={t('stock.emptyBody')}
        action={<RouterButton to="/products">{t('stock.toProducts')}</RouterButton>}
      />
    );
  }
  const titles = {
    low: ['stock.noneLowTitle', 'stock.noneLowBody'],
    out: ['stock.noneOutTitle', 'stock.noneOutBody'],
    below: ['stock.noneBelowTitle', 'stock.noneBelowBody'],
  } as const;
  const [title, body] = titles[show];
  return <EmptyState icon={IconPackages} title={t(title)} description={t(body)} />;
}
