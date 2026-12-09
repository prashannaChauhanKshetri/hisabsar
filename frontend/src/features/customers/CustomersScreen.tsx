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
import { IconCloudOff, IconLock, IconPlus, IconSearch, IconUsers } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { type Customer, CustomersListShow } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { DateText } from '@/components/ui/DateText';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterAnchor } from '@/components/ui/RouterLinks';

import { useCustomerPages } from './api';
import { CustomerDialog } from './CustomerDialog';
import classes from './customers.module.css';
import { Owed } from './Owed';
import { formatPhone } from '@/lib/phone';
import { useRememberedState } from '@/lib/remembered-filters';

const SHOWS = Object.values(CustomersListShow);

interface CustomersScreenProps {
  canView: boolean;
  canManage: boolean;
  /** The filter to start with, e.g. from Home's Credit card. */
  show?: CustomersListShow | undefined;
}

/** Customers (2D): who buys on credit and what each owes, largest first, overdue in red. */
export function CustomersScreen({ canView, canManage, show = 'all' }: CustomersScreenProps) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const add = canManage
    ? () => {
        setAdding(true);
      }
    : undefined;
  return (
    <>
      <PageHeader
        title={t('nav.customers')}
        actions={
          add && (
            <Button leftSection={<IconPlus size={18} stroke={1.75} />} onClick={add}>
              {t('customers.add')}
            </Button>
          )
        }
      />
      {canView ? (
        <Customers key={show} onAdd={add} initialShow={show} />
      ) : (
        <EmptyState
          icon={IconLock}
          title={t('customers.notAllowedTitle')}
          description={t('customers.notAllowedBody')}
        />
      )}
      {adding && (
        <CustomerDialog
          customer={null}
          onClose={() => {
            setAdding(false);
          }}
        />
      )}
    </>
  );
}

function Customers({
  onAdd,
  initialShow,
}: {
  onAdd: (() => void) | undefined;
  initialShow: CustomersListShow;
}) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useRememberedState('customers.search', '');
  const [debounced] = useDebouncedValue(search.trim(), 250);
  const [show, setShow] = useState<CustomersListShow>(initialShow);
  const pages = useCustomerPages({ show, ...(debounced ? { search: debounced } : {}) });
  const customers = pages.data?.pages.flatMap((p) => p.results) ?? [];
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
          placeholder={t('customers.search')}
          aria-label={t('customers.search')}
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
          }}
          autoComplete="off"
        />
        <SegmentedControl
          w={{ base: '100%', sm: 'auto' }}
          aria-label={t('customers.show')}
          data={SHOWS.map((value) => ({ value, label: t(`customers.shows.${value}`) }))}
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
      ) : customers.length === 0 ? (
        <Card>
          {debounced || show !== 'all' ? (
            <EmptyState
              icon={IconSearch}
              title={debounced ? t('customers.noResultsTitle') : t(`customers.nobody.${show}`)}
              description={debounced ? t('customers.noResultsBody') : t('customers.nobodyBody')}
            />
          ) : (
            <EmptyState
              icon={IconUsers}
              title={t('customers.emptyTitle')}
              description={t('customers.emptyBody')}
              action={onAdd && <Button onClick={onAdd}>{t('customers.add')}</Button>}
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
              {customers.map((customer) => (
                <li key={customer.id}>
                  <CustomerRow customer={customer} />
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
                {t('customers.loadMore')}
              </Button>
            </Group>
          )}
        </Stack>
      )}
    </>
  );
}

function CustomerRow({ customer }: { customer: Customer }) {
  const { t } = useTranslation();
  return (
    <RouterAnchor
      to="/customers/$customerId"
      params={{ customerId: customer.id }}
      underline="never"
      className={classes.row}
    >
      <span className={classes.rowMain}>
        <Group gap="xs" wrap="nowrap">
          <Text span fw={600} truncate c={hs('text')}>
            {customer.name}
          </Text>
          {!customer.isActive && (
            <Badge variant="light" color="gray" size="sm">
              {t('customers.inactive')}
            </Badge>
          )}
        </Group>
        <Text span size="sm" c={hs('text2')} className={classes.details}>
          <span className="hs-num" translate="no">
            {formatPhone(customer.phone)}
          </span>
          {' · '}
          {customer.lastBillAt ? (
            <>
              {t('customers.lastBill')} <DateText value={customer.lastBillAt} inherit />
            </>
          ) : (
            t('customers.noBills')
          )}
        </Text>
      </span>
      <Owed npr={customer.balanceNpr} overdueNpr={customer.overdueNpr} />
    </RouterAnchor>
  );
}
