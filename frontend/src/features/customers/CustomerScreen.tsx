import { Badge, Button, Card, Group, Skeleton, Stack, Tabs, Text } from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import {
  IconArrowLeft,
  IconCloudOff,
  IconLock,
  IconPencil,
  IconPrinter,
  IconReceipt,
} from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCustomersDetail } from '@/api/hisabsar';
import type { Customer, CustomerBill, CustomerLedgerEntry } from '@/api/model';
import { hs } from '@/app/tokens';
import { DateText } from '@/components/ui/DateText';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterActionIcon, RouterAnchor } from '@/components/ui/RouterLinks';
import { usePrint } from '@/components/ui/use-print';

import { useBillPages, useLedgerPages, wholeStatement } from './api';
import { CustomerDialog } from './CustomerDialog';
import classes from './customers.module.css';
import { Owed } from './Owed';
import { formatPhone } from '@/lib/phone';
import { ReceiveDialog } from './ReceiveDialog';
import { ReversePaymentDialog } from './ReversePaymentDialog';
import { StatementPrint, type StatementToPrint } from './StatementPrint';
import { useEntryWords } from './words';
import { useDigits } from '@/lib/use-digits';

interface CustomerScreenProps {
  customerId: string;
  canView: boolean;
  canManage: boolean;
  canReceive: boolean;
  shopName: string;
  /** This device's counter, if it is one: cash received goes into its drawer. */
  register: { id: string; code: string } | null;
}

/** One customer: what they owe and what is overdue, Receive payment, the statement and bills. */
export function CustomerScreen({
  customerId,
  canView,
  canManage,
  canReceive,
  shopName,
  register,
}: CustomerScreenProps) {
  const digits = useDigits();
  const { t } = useTranslation();
  const customer = useCustomersDetail(customerId, { query: { enabled: canView } });
  const [dialog, setDialog] = useState<'edit' | 'receive' | null>(null);
  const [reversing, setReversing] = useState<CustomerLedgerEntry | null>(null);
  const [printError, setPrintError] = useState(false);
  const [gathering, setGathering] = useState(false);
  const { print, sheet } = usePrint(
    (statement: StatementToPrint) => <StatementPrint shopName={shopName} statement={statement} />,
    'a4',
  );
  const name = customer.data?.name ?? t('nav.customers');
  const mayReceive = canReceive && (customer.data?.balanceNpr ?? 0) > 0;

  const printStatement = async () => {
    if (!customer.data) return;
    setPrintError(false);
    setGathering(true);
    try {
      const { entries, more } = await wholeStatement(customerId);
      await print({ customer: customer.data, entries, more, printedAt: new Date() });
    } catch {
      setPrintError(true);
    } finally {
      setGathering(false);
    }
  };
  const actions = customer.data && (
    <CustomerActions
      canManage={canManage}
      mayReceive={mayReceive}
      printing={gathering}
      onEdit={() => {
        setDialog('edit');
      }}
      onPrint={() => void printStatement()}
      onReceive={() => {
        setDialog('receive');
      }}
    />
  );
  useHotkeys([
    [
      'r',
      () => {
        if (mayReceive) setDialog('receive');
      },
    ],
    ['mod+p', () => void printStatement()],
  ]);

  if (!canView) {
    return (
      <>
        <PageHeader title={t('nav.customers')} />
        <EmptyState
          icon={IconLock}
          title={t('customers.notAllowedTitle')}
          description={t('customers.notAllowedBody')}
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={name}
        breadcrumb={[t('nav.customers'), name]}
        back={
          <RouterActionIcon to="/customers" variant="subtle" aria-label={t('nav.customers')}>
            <IconArrowLeft size={20} stroke={1.75} />
          </RouterActionIcon>
        }
        actions={
          actions && (
            <Group gap="sm" visibleFrom="sm" wrap="nowrap">
              {actions}
            </Group>
          )
        }
      />
      {customer.isPending ? (
        <Skeleton h="12rem" radius="lg" aria-busy />
      ) : customer.isError ? (
        <Card>
          <ErrorAlert>{t(`errors.${customer.error.code}`)}</ErrorAlert>
        </Card>
      ) : (
        <Stack gap="md">
          <Card padding="lg">
            <div className={classes.head}>
              <div>
                <Owed npr={customer.data.balanceNpr} overdueNpr={customer.data.overdueNpr} large />
                {!customer.data.isActive && (
                  <Badge variant="light" color="gray" mt="xs">
                    {t('customers.inactive')}
                  </Badge>
                )}
              </div>
              <Facts customer={customer.data} />
            </div>
            <Group gap="sm" mt="md" hiddenFrom="sm" grow>
              {actions}
            </Group>
            {printError && (
              <Stack mt="md">
                <ErrorAlert>{t('customers.printFailed')}</ErrorAlert>
              </Stack>
            )}
          </Card>
          <Card padding="lg">
            <Tabs defaultValue="statement" keepMounted={false}>
              <Tabs.List mb="sm">
                <Tabs.Tab value="statement">{t('customers.statement')}</Tabs.Tab>
                <Tabs.Tab value="bills">
                  {t('customers.bills')}
                  {customer.data.billCount > 0 && (
                    <Text span c={hs('text2')} className="hs-num">
                      {' '}
                      {digits(customer.data.billCount)}
                    </Text>
                  )}
                </Tabs.Tab>
              </Tabs.List>
              <Tabs.Panel value="statement">
                <Statement
                  customerId={customerId}
                  canReverse={canReceive}
                  onReverse={setReversing}
                />
              </Tabs.Panel>
              <Tabs.Panel value="bills">
                <Bills customerId={customerId} />
              </Tabs.Panel>
            </Tabs>
          </Card>
        </Stack>
      )}
      {dialog === 'edit' && customer.data && (
        <CustomerDialog
          customer={customer.data}
          onClose={() => {
            setDialog(null);
          }}
        />
      )}
      {dialog === 'receive' && customer.data && (
        <ReceiveDialog
          customer={customer.data}
          register={register}
          onClose={() => {
            setDialog(null);
          }}
        />
      )}
      {reversing && (
        <ReversePaymentDialog
          customerId={customerId}
          entry={reversing}
          onClose={() => {
            setReversing(null);
          }}
        />
      )}
      {sheet}
    </>
  );
}

interface ActionsProps {
  canManage: boolean;
  mayReceive: boolean;
  printing: boolean;
  onEdit: () => void;
  onPrint: () => void;
  onReceive: () => void;
}

/** Edit, Print statement and (when something is owed) Receive payment, the one primary action. */
function CustomerActions(props: ActionsProps) {
  const { t } = useTranslation();
  return (
    <>
      {props.canManage && (
        <Button
          variant="default"
          leftSection={<IconPencil size={18} stroke={1.75} />}
          onClick={props.onEdit}
        >
          {t('customers.edit')}
        </Button>
      )}
      <Button
        variant="default"
        leftSection={<IconPrinter size={18} stroke={1.75} />}
        loading={props.printing}
        onClick={props.onPrint}
      >
        {t('customers.print')}
      </Button>
      {props.mayReceive && <Button onClick={props.onReceive}>{t('customers.receive')}</Button>}
    </>
  );
}

function Facts({ customer }: { customer: Customer }) {
  const { t } = useTranslation();
  return (
    <dl className={classes.facts}>
      <div>
        <dt>{t('customers.phone')}</dt>
        <dd className="hs-num" translate="no">
          {formatPhone(customer.phone)}
        </dd>
      </div>
      {customer.address && (
        <div>
          <dt>{t('customers.address')}</dt>
          <dd>{customer.address}</dd>
        </div>
      )}
      <div>
        <dt>{t('customers.bills')}</dt>
        <dd>
          {customer.lastBillAt ? (
            <>
              {t('customers.billCount', { count: customer.billCount })}
              {' · '}
              {t('customers.lastBill')} <DateText value={customer.lastBillAt} inherit />
            </>
          ) : (
            t('customers.noBills')
          )}
        </dd>
      </div>
      {customer.note && (
        <div>
          <dt>{t('customers.note')}</dt>
          <dd>{customer.note}</dd>
        </div>
      )}
    </dl>
  );
}

function LoadError({ retry }: { retry: () => void }) {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={IconCloudOff}
      title={t('routeError.title')}
      description={t('routeError.body')}
      action={
        <Button variant="default" onClick={retry}>
          {t('routeError.retry')}
        </Button>
      }
    />
  );
}

function LoadMore({
  pages,
}: {
  pages: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown };
}) {
  const { t } = useTranslation();
  if (!pages.hasNextPage) return null;
  return (
    <Group justify="center" mt="md">
      <Button
        variant="default"
        loading={pages.isFetchingNextPage}
        onClick={() => void pages.fetchNextPage()}
      >
        {t('customers.loadMore')}
      </Button>
    </Group>
  );
}

interface StatementProps {
  customerId: string;
  canReverse: boolean;
  onReverse: (entry: CustomerLedgerEntry) => void;
}

/** Every credit bill, return, cancel and payment, newest first, with what was owed after each. */
function Statement({ customerId, canReverse, onReverse }: StatementProps) {
  const { t } = useTranslation();
  const pages = useLedgerPages(customerId);
  const entries = pages.data?.pages.flatMap((p) => p.results) ?? [];
  if (pages.isPending) return <Skeleton h="10rem" aria-busy />;
  if (pages.isError) return <LoadError retry={() => void pages.refetch()} />;
  if (entries.length === 0) {
    return (
      <EmptyState
        icon={IconReceipt}
        title={t('customers.emptyStatementTitle')}
        description={t('customers.emptyStatementBody')}
      />
    );
  }
  return (
    <>
      <ul className={classes.lines}>
        {entries.map((entry) => (
          <EntryRow
            key={entry.id}
            entry={entry}
            {...(canReverse && entry.kind === 'PAYMENT' && !entry.reversed
              ? {
                  onReverse: () => {
                    onReverse(entry);
                  },
                }
              : {})}
          />
        ))}
      </ul>
      <LoadMore pages={pages} />
    </>
  );
}

function EntryRow({ entry, onReverse }: { entry: CustomerLedgerEntry; onReverse?: () => void }) {
  const { t } = useTranslation();
  const words = useEntryWords()(entry);
  return (
    <li className={classes.entry}>
      <div className={classes.entryMain}>
        <Text fw={600} size="sm">
          {words.head}
          {words.bill && entry.saleId && (
            <>
              {' · '}
              <RouterAnchor to="/bills" search={{ bill: entry.saleId }} inherit underline="always">
                {words.bill}
              </RouterAnchor>
            </>
          )}
          {entry.reversed && (
            <Badge variant="light" color="gray" size="sm" ml="xs">
              {t('customers.reversedMark')}
            </Badge>
          )}
        </Text>
        <Text size="sm" c={hs('text2')}>
          <DateText value={entry.at} inherit />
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
          {t('customers.balanceAfter')} {entry.balanceAfterNpr < 0 && '−'}
          <MoneyText value={Math.abs(entry.balanceAfterNpr)} inherit />
        </Text>
      </div>
      {onReverse && (
        <Button variant="subtle" onClick={onReverse} className={classes.entryAction}>
          {t('customers.reverse')}
        </Button>
      )}
    </li>
  );
}

/** The bills that named this customer, credit or not, newest first. */
function Bills({ customerId }: { customerId: string }) {
  const { t } = useTranslation();
  const pages = useBillPages(customerId);
  const bills = pages.data?.pages.flatMap((p) => p.results) ?? [];
  if (pages.isPending) return <Skeleton h="10rem" aria-busy />;
  if (pages.isError) return <LoadError retry={() => void pages.refetch()} />;
  if (bills.length === 0) {
    return (
      <EmptyState
        icon={IconReceipt}
        title={t('customers.noBills')}
        description={t('customers.noBillsBody')}
      />
    );
  }
  return (
    <>
      <ul className={classes.lines}>
        {bills.map((bill) => (
          <BillRow key={bill.id} bill={bill} />
        ))}
      </ul>
      <LoadMore pages={pages} />
    </>
  );
}

function BillRow({ bill }: { bill: CustomerBill }) {
  const { t } = useTranslation();
  const cancelled = bill.status === 'CANCELLED';
  return (
    <li className={classes.entry}>
      <div className={classes.entryMain}>
        <Text fw={600} size="sm">
          <RouterAnchor to="/bills" search={{ bill: bill.id }} inherit underline="always">
            {t('customers.billNo', { number: bill.billNo })}
          </RouterAnchor>
          {cancelled && (
            <Badge variant="light" color="gray" size="sm" ml="xs">
              {t('customers.cancelledMark')}
            </Badge>
          )}
        </Text>
        <Text size="sm" c={hs('text2')}>
          <DateText value={bill.billedAt} inherit />
          {' · '}
          {t('customers.pieces', { count: bill.pieces })}
        </Text>
      </div>
      <div className={classes.entryAmounts}>
        <MoneyText value={bill.totalNpr} fw={600} td={cancelled ? 'line-through' : undefined} />
        {bill.creditNpr > 0 && (
          <Text size="xs" c={hs('text2')}>
            {t('customers.onCredit')} <MoneyText value={bill.creditNpr} inherit />
          </Text>
        )}
      </div>
    </li>
  );
}
