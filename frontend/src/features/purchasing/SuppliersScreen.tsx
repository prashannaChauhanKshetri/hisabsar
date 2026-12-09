import {
  Badge,
  Button,
  Card,
  Group,
  Kbd,
  SegmentedControl,
  Skeleton,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useDebouncedValue, useHotkeys } from '@mantine/hooks';
import {
  IconBuildingWarehouse,
  IconCloudOff,
  IconLock,
  IconPlus,
  IconSearch,
} from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { type Supplier, SuppliersListShow } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { DateText } from '@/components/ui/DateText';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterAnchor } from '@/components/ui/RouterLinks';
import { noonInNepal } from '@/lib/calendar';
import { useRememberedState } from '@/lib/remembered-filters';

import { useSupplierPages } from './api';
import { Balance } from './Balance';
import classes from './purchasing.module.css';
import { SupplierDialog } from './SupplierDialog';

const SHOWS = Object.values(SuppliersListShow);

/** Suppliers (2C): who the shop buys from, and what it owes each, largest first. */
export function SuppliersScreen({ canBuy }: { canBuy: boolean }) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader
        title={t('nav.suppliers')}
        actions={
          canBuy && (
            <Button
              leftSection={<IconPlus size={18} stroke={1.75} />}
              onClick={() => {
                setAdding(true);
              }}
            >
              {t('suppliers.add')}
            </Button>
          )
        }
      />
      {canBuy ? (
        <Suppliers
          onAdd={() => {
            setAdding(true);
          }}
        />
      ) : (
        <EmptyState
          icon={IconLock}
          title={t('suppliers.notAllowedTitle')}
          description={t('suppliers.notAllowedBody')}
        />
      )}
      {adding && (
        <SupplierDialog
          supplier={null}
          onClose={() => {
            setAdding(false);
          }}
        />
      )}
    </>
  );
}

function Suppliers({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useRememberedState('suppliers.search', '');
  const [debounced] = useDebouncedValue(search.trim(), 250);
  const [show, setShow] = useRememberedState<SuppliersListShow>('suppliers.show', 'active');
  const pages = useSupplierPages({ show, ...(debounced ? { search: debounced } : {}) });
  const suppliers = pages.data?.pages.flatMap((p) => p.results) ?? [];
  useHotkeys([['/', () => searchRef.current?.focus()]]);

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
          placeholder={t('suppliers.search')}
          aria-label={t('suppliers.search')}
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
          }}
          autoComplete="off"
        />
        <SegmentedControl
          w={{ base: '100%', sm: 'auto' }}
          aria-label={t('suppliers.show')}
          data={SHOWS.map((value) => ({ value, label: t(`suppliers.shows.${value}`) }))}
          value={show}
          onChange={(value) => {
            setShow(value);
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
      ) : suppliers.length === 0 ? (
        <Card>
          {debounced || show !== 'active' ? (
            <EmptyState
              icon={IconSearch}
              title={t('suppliers.noResultsTitle')}
              description={t('suppliers.noResultsBody')}
            />
          ) : (
            <EmptyState
              icon={IconBuildingWarehouse}
              title={t('suppliers.emptyTitle')}
              description={t('suppliers.emptyBody')}
              action={<Button onClick={onAdd}>{t('suppliers.add')}</Button>}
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
              {suppliers.map((supplier) => (
                <li key={supplier.id}>
                  <SupplierRow supplier={supplier} />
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
                {t('suppliers.loadMore')}
              </Button>
            </Group>
          )}
        </Stack>
      )}
    </>
  );
}

function SupplierRow({ supplier }: { supplier: Supplier }) {
  const { t } = useTranslation();
  return (
    <RouterAnchor
      to="/suppliers/$supplierId"
      params={{ supplierId: supplier.id }}
      underline="never"
      className={classes.row}
    >
      <span className={classes.rowMain}>
        <Group gap="xs" wrap="nowrap">
          <Text span fw={600} truncate c={hs('text')}>
            {supplier.name}
          </Text>
          {!supplier.isActive && (
            <Badge variant="light" color="gray" size="sm">
              {t('suppliers.inactive')}
            </Badge>
          )}
        </Group>
        <Text span size="sm" c={hs('text2')} className={classes.details}>
          {supplier.phone && (
            <span className="hs-num" translate="no">
              {supplier.phone}
            </span>
          )}
          {supplier.phone && ' · '}
          {supplier.lastPurchaseOn ? (
            <>
              {t('suppliers.lastBought')}{' '}
              <DateText value={noonInNepal(supplier.lastPurchaseOn)} inherit />
            </>
          ) : (
            t('suppliers.nothingBought')
          )}
        </Text>
      </span>
      <Balance npr={supplier.balanceNpr} />
    </RouterAnchor>
  );
}
