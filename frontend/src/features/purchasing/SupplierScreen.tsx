import { Badge, Button, Card, Group, Skeleton, Stack, Text, Title } from '@mantine/core';
import {
  IconArrowLeft,
  IconCloudOff,
  IconPencil,
  IconReceipt,
  IconTruckDelivery,
} from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useSuppliersDetail } from '@/api/hisabsar';
import type { LedgerEntry, Supplier } from '@/api/model';
import { hs } from '@/app/tokens';
import { DateText } from '@/components/ui/DateText';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterActionIcon, RouterAnchor, RouterButton } from '@/components/ui/RouterLinks';
import { noonInNepal } from '@/lib/calendar';

import { useLedgerPages } from './api';
import { Balance } from './Balance';
import { PayDialog } from './PayDialog';
import classes from './purchasing.module.css';
import { ReversePaymentDialog } from './ReversePaymentDialog';
import { SupplierDialog } from './SupplierDialog';

interface SupplierScreenProps {
  supplierId: string;
  canBuy: boolean;
  canPay: boolean;
}

/** One supplier: what the shop owes, Pay supplier, and the statement line by line. */
export function SupplierScreen({ supplierId, canBuy, canPay }: SupplierScreenProps) {
  const { t } = useTranslation();
  const supplier = useSuppliersDetail(supplierId, { query: { enabled: canBuy } });
  const [dialog, setDialog] = useState<'edit' | 'pay' | null>(null);
  const [reversing, setReversing] = useState<LedgerEntry | null>(null);
  const name = supplier.data?.name ?? t('nav.suppliers');
  const owed = supplier.data?.balanceNpr ?? 0;

  return (
    <>
      <PageHeader
        title={name}
        breadcrumb={[t('nav.suppliers'), name]}
        back={
          <RouterActionIcon to="/suppliers" variant="subtle" aria-label={t('nav.suppliers')}>
            <IconArrowLeft size={20} stroke={1.75} />
          </RouterActionIcon>
        }
        actions={
          supplier.data && (
            <Group gap="sm" visibleFrom="sm" wrap="nowrap">
              <SupplierActions
                supplier={supplier.data}
                canPay={canPay}
                onEdit={() => {
                  setDialog('edit');
                }}
                onPay={() => {
                  setDialog('pay');
                }}
              />
            </Group>
          )
        }
      />
      {supplier.isPending ? (
        <Skeleton h="12rem" radius="lg" aria-busy />
      ) : supplier.isError ? (
        <Card>
          <ErrorAlert>{t(`errors.${supplier.error.code}`)}</ErrorAlert>
        </Card>
      ) : (
        <Stack gap="md">
          <Card padding="lg">
            <div className={classes.supplierHead}>
              <div>
                <Balance npr={owed} large />
                {!supplier.data.isActive && (
                  <Badge variant="light" color="gray" mt="xs">
                    {t('suppliers.inactive')}
                  </Badge>
                )}
              </div>
              <Details supplier={supplier.data} />
            </div>
            <Group gap="sm" mt="md" hiddenFrom="sm" grow>
              <SupplierActions
                supplier={supplier.data}
                canPay={canPay}
                onEdit={() => {
                  setDialog('edit');
                }}
                onPay={() => {
                  setDialog('pay');
                }}
              />
            </Group>
          </Card>
          <Statement supplierId={supplierId} canPay={canPay} onReverse={setReversing} />
        </Stack>
      )}
      {dialog === 'edit' && supplier.data && (
        <SupplierDialog
          supplier={supplier.data}
          onClose={() => {
            setDialog(null);
          }}
        />
      )}
      {dialog === 'pay' && supplier.data && (
        <PayDialog
          supplier={supplier.data}
          onClose={() => {
            setDialog(null);
          }}
        />
      )}
      {reversing && (
        <ReversePaymentDialog
          supplierId={supplierId}
          entry={reversing}
          onClose={() => {
            setReversing(null);
          }}
        />
      )}
    </>
  );
}

interface ActionsProps {
  supplier: Supplier;
  canPay: boolean;
  onEdit: () => void;
  onPay: () => void;
}

/** Edit, New purchase and (when something is owed) Pay supplier, the one primary action. */
function SupplierActions({ supplier, canPay, onEdit, onPay }: ActionsProps) {
  const { t } = useTranslation();
  return (
    <>
      <Button
        variant="default"
        leftSection={<IconPencil size={18} stroke={1.75} />}
        onClick={onEdit}
      >
        {t('suppliers.edit')}
      </Button>
      {supplier.isActive && (
        <RouterButton
          to="/purchases/new"
          search={{ supplier: supplier.id }}
          variant={canPay && supplier.balanceNpr > 0 ? 'default' : 'filled'}
          leftSection={<IconTruckDelivery size={18} stroke={1.75} />}
        >
          {t('purchases.new')}
        </RouterButton>
      )}
      {canPay && supplier.balanceNpr > 0 && <Button onClick={onPay}>{t('suppliers.pay')}</Button>}
    </>
  );
}

function Details({ supplier }: { supplier: Supplier }) {
  const { t } = useTranslation();
  const rows = [
    [t('suppliers.phone'), supplier.phone],
    [t('suppliers.address'), supplier.address],
    [t('suppliers.pan'), supplier.panNo],
  ].filter(([, value]) => value);
  return (
    <dl className={classes.details2}>
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          {/* As the shop typed them: phone, address, PAN. */}
          <dd className="hs-num" translate="no">
            {value}
          </dd>
        </div>
      ))}
      <div>
        <dt>{t('suppliers.purchases')}</dt>
        <dd>
          {supplier.lastPurchaseOn ? (
            <>
              {t('suppliers.purchaseCount', { count: supplier.purchaseCount })}
              {' · '}
              {t('suppliers.lastBought')}{' '}
              <DateText value={noonInNepal(supplier.lastPurchaseOn)} inherit />
            </>
          ) : (
            t('suppliers.nothingBought')
          )}
        </dd>
      </div>
    </dl>
  );
}

interface StatementProps {
  supplierId: string;
  canPay: boolean;
  onReverse: (entry: LedgerEntry) => void;
}

/** Every purchase, payment and correction, newest first, with what was owed after each. */
function Statement({ supplierId, canPay, onReverse }: StatementProps) {
  const { t } = useTranslation();
  const pages = useLedgerPages(supplierId);
  const entries = pages.data?.pages.flatMap((p) => p.results) ?? [];
  return (
    <Card padding="lg" component="section" aria-labelledby="statement">
      <Title order={3} size="h4" id="statement" mb="xs">
        {t('suppliers.statement')}
      </Title>
      {pages.isPending ? (
        <Skeleton h="10rem" aria-busy />
      ) : pages.isError ? (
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
      ) : entries.length === 0 ? (
        <EmptyState
          icon={IconReceipt}
          title={t('suppliers.emptyStatementTitle')}
          description={t('suppliers.emptyStatementBody')}
        />
      ) : (
        <>
          <ul className={classes.statement}>
            {entries.map((entry) => (
              <EntryRow
                key={entry.id}
                entry={entry}
                {...(canPay && entry.kind === 'PAYMENT' && !entry.reversed
                  ? {
                      onReverse: () => {
                        onReverse(entry);
                      },
                    }
                  : {})}
              />
            ))}
          </ul>
          {pages.hasNextPage && (
            <Group justify="center" mt="md">
              <Button
                variant="default"
                loading={pages.isFetchingNextPage}
                onClick={() => void pages.fetchNextPage()}
              >
                {t('suppliers.loadMore')}
              </Button>
            </Group>
          )}
        </>
      )}
    </Card>
  );
}

function EntryRow({ entry, onReverse }: { entry: LedgerEntry; onReverse?: () => void }) {
  const { t } = useTranslation();
  const bill = entry.purchaseId && (
    <RouterAnchor to="/purchases" search={{ open: entry.purchaseId }} inherit underline="always">
      {t('purchases.billNo', { number: entry.refNo })}
    </RouterAnchor>
  );
  const what = {
    PURCHASE: (
      <>
        {t('suppliers.kinds.PURCHASE')} · {bill}
      </>
    ),
    PAYMENT: (
      <>
        {t('suppliers.kinds.PAYMENT')} · {entry.method && t(`purchases.methods.${entry.method}`)}
        {bill && <> · {bill}</>}
      </>
    ),
    PURCHASE_CANCELLED: (
      <>
        {t('suppliers.kinds.PURCHASE_CANCELLED')} · {bill}
      </>
    ),
    PAYMENT_REVERSED: t('suppliers.kinds.PAYMENT_REVERSED'),
  }[entry.kind];
  return (
    <li className={classes.entry}>
      <div className={classes.entryMain}>
        <Text fw={600} size="sm">
          {what}
          {entry.reversed && (
            <Badge variant="light" color="gray" size="sm" ml="xs">
              {t('suppliers.reversedMark')}
            </Badge>
          )}
        </Text>
        <Text size="sm" c={hs('text2')}>
          <DateText value={entry.paidOn ? noonInNepal(entry.paidOn) : entry.at} inherit />
          {entry.by && ` · ${entry.by}`}
          {entry.note && ` · ${entry.note}`}
        </Text>
      </div>
      <div className={classes.entryAmounts}>
        <Text fw={600} className="hs-num">
          {entry.amountNpr > 0 ? '+' : '−'}
          <MoneyText value={Math.abs(entry.amountNpr)} inherit />
        </Text>
        <Text size="xs" c={hs('text2')}>
          {t('suppliers.balanceAfter')} {entry.balanceAfterNpr < 0 && '−'}
          <MoneyText value={Math.abs(entry.balanceAfterNpr)} inherit />
        </Text>
      </div>
      {onReverse && (
        <Button variant="subtle" onClick={onReverse} className={classes.entryAction}>
          {t('suppliers.reverse')}
        </Button>
      )}
    </li>
  );
}
