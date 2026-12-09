import {
  Badge,
  Button,
  Card,
  Group,
  Kbd,
  Skeleton,
  Stack,
  Tabs,
  Text,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { useHotkeys, useNetwork } from '@mantine/hooks';
import {
  IconCalendarCheck,
  IconCashMinus,
  IconCashPlus,
  IconDeviceDesktop,
  IconLock,
  IconReceipt2,
  IconUserDollar,
} from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getCashDayQueryKey, getCashDaysQueryKey, useCashDay } from '@/api/hisabsar';
import type { CashDay, CashDayRow, CashMovement, CashMovementKind } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { PeriodPicker } from '@/components/report/PeriodPicker';
import { usePeriod } from '@/components/report/use-period';
import { EmptyState } from '@/components/ui/EmptyState';
import { DateText } from '@/components/ui/DateText';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { MoneyText } from '@/components/ui/MoneyText';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterButton } from '@/components/ui/RouterLinks';
import { formatTime } from '@/lib/calendar';
import { useCashDayCache } from '@/lib/cash-day';
import { type DeviceRegister, useDevice } from '@/lib/device';
import { formatNpr } from '@/lib/money';
import { dismissCashStep, saveCashStep } from '@/lib/offline/cash';
import { deviceDb } from '@/lib/offline/db';
import { dismissPayment, savePayment } from '@/lib/offline/payments';
import { usePreferences } from '@/lib/preferences';
import { useSyncState } from '@/lib/sync-status';

import { useDayPages } from './api';
import { CashBook } from './CashBook';
import type { CashSearch, CashTab } from './cash-search';
import classes from './cash.module.css';
import { CloseDayDialog } from './CloseDayDialog';
import { differenceOf } from './count';
import { type DayView, dayView } from './day';
import { DayDialog } from './DayDialog';
import { ExpensesTab } from './ExpensesTab';
import { MoveCashDialog } from './MoveCashDialog';
import { ReceiveCreditDialog } from './ReceiveCreditDialog';
import { useDigits } from '@/lib/use-digits';

/**
 * Cash & Day close (plan §12.7.9): the counter's drawer today (1E); for those who close days, the
 * cash book across days and the shop's expenses (2F).
 */
interface CashScreenProps {
  canUse: boolean;
  canClose: boolean;
  /** Receive credit paid back (payments.receive, 2D). */
  canReceive: boolean;
  /** Add a customer while receiving (customers.manage). */
  canAddCustomers: boolean;
  shopName: string;
  search: CashSearch;
  onSearch: (next: CashSearch) => void;
}

export function CashScreen({
  canUse,
  canClose,
  canReceive,
  canAddCustomers,
  shopName,
  search,
  onSearch,
}: CashScreenProps) {
  const { t } = useTranslation();
  // The cash book and expenses are for those who close days; everyone else sees today only.
  const tab: CashTab = canClose ? (search.tab ?? 'today') : 'today';
  return (
    <>
      <PageHeader title={t('nav.cash')} />
      {canClose && (
        <Tabs
          value={tab}
          onChange={(value) => {
            const next = value === 'book' || value === 'expenses' ? value : undefined;
            onSearch({ ...search, tab: next });
          }}
          className={classes.tabs}
        >
          <Tabs.List>
            <Tabs.Tab value="today">{t('cashBook.tab_today')}</Tabs.Tab>
            <Tabs.Tab value="book">{t('cashBook.tab_book')}</Tabs.Tab>
            <Tabs.Tab value="expenses">{t('cashBook.tab_expenses')}</Tabs.Tab>
          </Tabs.List>
        </Tabs>
      )}
      {tab === 'today' ? (
        <Today
          canUse={canUse}
          canClose={canClose}
          canReceive={canReceive}
          canAddCustomers={canAddCustomers}
        />
      ) : (
        <AcrossDays tab={tab} shopName={shopName} search={search} onSearch={onSearch} />
      )}
    </>
  );
}

/** The cash book or the expenses, for a period kept in the address (as Reports keep theirs). */
function AcrossDays({
  tab,
  shopName,
  search,
  onSearch,
}: {
  tab: 'book' | 'expenses';
  shopName: string;
  search: CashSearch;
  onSearch: (next: CashSearch) => void;
}) {
  const period = usePeriod(search);
  const controls = (
    <PeriodPicker
      period={period}
      onChange={(next) => {
        onSearch({ ...search, ...next });
      }}
    />
  );
  return tab === 'book' ? (
    <CashBook period={period} controls={controls} shopName={shopName} />
  ) : (
    <ExpensesTab period={period} controls={controls} shopName={shopName} />
  );
}

function Today({
  canUse,
  canClose,
  canReceive,
  canAddCustomers,
}: Pick<CashScreenProps, 'canUse' | 'canClose' | 'canReceive' | 'canAddCustomers'>) {
  const { t } = useTranslation();
  const register = useDevice((s) => s.register);
  return (
    <>
      {!canUse ? (
        <EmptyState
          icon={IconLock}
          title={t('cash.notAllowedTitle')}
          description={t('cash.notAllowedBody')}
        />
      ) : register ? (
        <Drawer
          register={register}
          canClose={canClose}
          canReceive={canReceive}
          canAddCustomers={canAddCustomers}
        />
      ) : (
        <EmptyState
          icon={IconDeviceDesktop}
          title={t('cash.noRegisterTitle')}
          description={t('cash.noRegisterBody')}
          action={
            <RouterButton to="/settings" search={{ section: 'device' }}>
              {t('sell.noRegisterAction')}
            </RouterButton>
          }
        />
      )}
    </>
  );
}

interface DrawerProps {
  register: DeviceRegister;
  canClose: boolean;
  canReceive: boolean;
  canAddCustomers: boolean;
}

function Drawer({ register, canClose, canReceive, canAddCustomers }: DrawerProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [shown, setShown] = useState<{ id: string; justClosed: boolean } | null>(null);
  const day = useCashDay({ registerId: register.id });
  const cached = useCashDayCache((s) => s.known[register.id]);
  const remember = useCashDayCache((s) => s.remember);
  const steps = useLiveQuery(
    () => deviceDb.cashOutbox.where('registerId').equals(register.id).sortBy('createdAt'),
    [register.id],
  );
  const payments = useLiveQuery(
    () => deviceDb.paymentOutbox.where('registerId').equals(register.id).sortBy('createdAt'),
    [register.id],
  );
  const waiting =
    (steps?.filter((s) => s.status === 'pending').length ?? 0) +
    (payments?.filter((p) => p.status === 'pending').length ?? 0);
  const { refetch } = day;

  useEffect(() => {
    if (day.data) remember(register.id, day.data.day);
  }, [day.data, register.id, remember]);
  // A step was sent (or a new one waits): the server's figures change with it.
  useEffect(() => {
    void refetch();
  }, [waiting, refetch]);

  if (steps === undefined || payments === undefined || (day.isPending && !cached)) {
    return <Skeleton h="20rem" radius="lg" />;
  }
  const server = day.data ? day.data.day : (cached?.day ?? null);
  const view = dayView(server, steps, payments);
  const refused = steps.filter((s) => s.status === 'refused');
  const refusedPayments = payments.filter((p) => p.status === 'refused');

  return (
    <Stack gap="lg">
      {refused.map((s) => (
        <ErrorAlert key={s.clientUuid}>
          <Group justify="space-between" gap="sm">
            <span>
              {t(`cash.refused_${s.step.kind === 'OPEN' ? 'open' : 'step'}`, {
                amount: formatNpr(s.step.amountNpr),
              })}{' '}
              {t(`cash.reason_${s.refusedCode ?? 'other'}`, {
                defaultValue: t('cash.reason_other'),
              })}
            </span>
            <Button variant="default" onClick={() => void dismissCashStep(deviceDb, s.clientUuid)}>
              {t('cash.dismiss')}
            </Button>
          </Group>
        </ErrorAlert>
      ))}
      {refusedPayments.map((p) => (
        <ErrorAlert key={p.clientUuid}>
          <Group justify="space-between" gap="sm">
            <span>
              {t('cash.refused_payment', { amount: formatNpr(p.amountNpr) })}{' '}
              {t(`errors.${p.refusedCode ?? 'unknown'}`, { defaultValue: t('cash.reason_other') })}
            </span>
            <Button variant="default" onClick={() => void dismissPayment(deviceDb, p.clientUuid)}>
              {t('cash.dismiss')}
            </Button>
          </Group>
        </ErrorAlert>
      ))}
      {view ? (
        <OpenDay
          view={view}
          server={day.data?.day ?? null}
          register={register}
          movements={server?.movements ?? []}
          staleSince={day.isError ? (cached?.at ?? null) : null}
          canClose={canClose}
          canReceive={canReceive}
          canAddCustomers={canAddCustomers}
          onStale={() => void refetch()}
          onClosed={(closed) => {
            remember(register.id, null);
            queryClient.setQueryData(getCashDayQueryKey({ registerId: register.id }), {
              day: null,
            });
            void queryClient.invalidateQueries({ queryKey: getCashDaysQueryKey() });
            setShown({ id: closed.id, justClosed: true });
          }}
        />
      ) : (
        <StartDay register={register} />
      )}
      <EarlierDays
        registerId={register.id}
        onOpen={(id) => {
          setShown({ id, justClosed: false });
        }}
      />
      {shown && (
        <DayDialog
          dayId={shown.id}
          justClosed={shown.justClosed}
          onClose={() => {
            setShown(null);
          }}
        />
      )}
    </Stack>
  );
}

function StartDay({ register }: { register: DeviceRegister }) {
  const { t } = useTranslation();
  const [float, setFloat] = useState<number | null>(null);
  return (
    <Card padding="lg" maw="32rem">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (float === null) return;
          void saveCashStep(deviceDb, { registerId: register.id, kind: 'OPEN', amountNpr: float });
        }}
      >
        <Stack gap="md">
          <div>
            <Title order={2} size="h4">
              {t('cash.openTitle')}
            </Title>
            <Text size="sm" c={hs('text2')} mt={4}>
              {t('cash.openHelp')}
            </Text>
          </div>
          <MoneyInput
            data-autofocus
            size="lg"
            label={t('cash.float')}
            value={float}
            onChange={setFloat}
          />
          <Button type="submit" size="lg" disabled={float === null}>
            {t('cash.open')}
          </Button>
        </Stack>
      </form>
    </Card>
  );
}

interface OpenDayProps {
  view: DayView;
  /** The open day as the server has it now; null offline or before it reached the server. */
  server: CashDay | null;
  register: DeviceRegister;
  movements: CashMovement[];
  /** The server could not be reached: its figures are from this time (ISO). */
  staleSince: string | null;
  canClose: boolean;
  canReceive: boolean;
  canAddCustomers: boolean;
  onStale: () => void;
  onClosed: (day: CashDay) => void;
}

const KINDS: { kind: CashMovementKind; key: string; icon: typeof IconCashPlus }[] = [
  { kind: 'CASH_IN', key: 'F6', icon: IconCashPlus },
  { kind: 'CASH_OUT', key: 'F7', icon: IconCashMinus },
  { kind: 'EXPENSE', key: 'F9', icon: IconReceipt2 },
];

function OpenDay(props: OpenDayProps) {
  const digits = useDigits();
  const { view, server, register, movements, staleSince, canClose, canReceive } = props;
  const { t } = useTranslation();
  const touch = useTouchMode();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const npr = (amount: number) => formatNpr(amount, { nepaliDigits });
  const [moving, setMoving] = useState<CashMovementKind | null>(null);
  const [closing, setClosing] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const names = useLiveQuery(
    () => deviceDb.customers.bulkGet(view.payments.map((p) => p.customerId)),
    [view.payments],
  );
  const { online } = useNetwork();
  const billsWaiting = useSyncState((s) => s.pending);
  const s = view.summary;
  // Closing needs the internet and everything this device made, so every bill is counted (C2).
  const blocked =
    !online || staleSince
      ? 'closeOffline'
      : billsWaiting > 0 || view.pending.length > 0 || view.payments.length > 0 || !server
        ? 'closeWaiting'
        : null;
  useHotkeys([
    ...KINDS.map(({ kind, key }): [string, () => void] => [
      key,
      () => {
        setMoving(kind);
      },
    ]),
    [
      'F8',
      () => {
        if (canClose && !blocked) setClosing(true);
      },
    ],
    [
      'F10',
      () => {
        if (canReceive) setReceiving(true);
      },
    ],
  ]);

  const rows: [string, number, '+' | '−' | ''][] = [
    [t('cash.floatRow'), s.floatNpr, ''],
    [t('cash.cashSales'), s.cashSalesNpr, '+'],
    ...(s.creditReceivedCashNpr > 0
      ? [[t('cash.creditReceived'), s.creditReceivedCashNpr, '+'] as [string, number, '+']]
      : []),
    [t('cash.cashRefunds'), s.cashRefundsNpr, '−'],
    [t('cash.CASH_IN'), s.cashInNpr, '+'],
    [t('cash.CASH_OUT'), s.cashOutNpr, '−'],
    [t('cash.EXPENSE'), s.expensesNpr, '−'],
  ];
  const list = [
    ...movements.map((m) => ({
      ...m,
      label: t(`cash.${m.kind}`),
      sign: m.kind === 'CASH_IN' ? '+' : '−',
      waiting: false,
    })),
    ...view.pending.map((p) => ({
      id: p.clientUuid,
      label: t(`cash.${p.step.kind as CashMovementKind}`),
      sign: p.step.kind === 'CASH_IN' ? '+' : '−',
      amountNpr: p.step.amountNpr,
      note: p.step.note ?? '',
      occurredAt: p.step.at,
      by: '',
      waiting: true,
    })),
    // Credit paid back here, until the server has it (then it is in "Credit received" above).
    ...view.payments.map((p, i) => ({
      id: p.clientUuid,
      label: p.method === 'CASH' ? t('cash.creditReceived') : t('cash.creditReceivedQr'),
      sign: '+',
      amountNpr: p.amountNpr,
      note: names?.[i]?.name ?? '',
      occurredAt: p.receivedAt,
      by: '',
      waiting: true,
    })),
  ];

  return (
    <>
      {view.openedOffline ? (
        <Text size="sm">{t('cash.openedOffline')}</Text>
      ) : (
        staleSince && (
          <Text size="sm">
            {t('cash.stale', { time: formatTime(new Date(staleSince), { nepaliDigits }) })}
          </Text>
        )
      )}
      <div className={classes.grid}>
        <Card padding="lg">
          <Text size="sm" c={hs('text2')}>
            {view.openedBy
              ? t('cash.openSinceBy', {
                  time: formatTime(new Date(view.openedAt), { nepaliDigits }),
                  name: view.openedBy,
                })
              : t('cash.openSince', {
                  time: formatTime(new Date(view.openedAt), { nepaliDigits }),
                })}
          </Text>
          <Text size="sm" c={hs('text2')} mt="md">
            {t('cash.expected')}
          </Text>
          <MoneyText value={s.expectedCashNpr} className={classes.hero} c={hs('text')} />
          <div className={classes.actionsBox}>
            <div className={classes.actions}>
              {KINDS.map(({ kind, key, icon: Icon }) => (
                <Button
                  key={kind}
                  variant="default"
                  size={touch ? 'lg' : 'sm'}
                  leftSection={<Icon size={18} stroke={1.75} />}
                  rightSection={touch ? null : <Kbd size="xs">{key}</Kbd>}
                  onClick={() => {
                    setMoving(kind);
                  }}
                >
                  {t(`cash.${kind}`)}
                </Button>
              ))}
              {canReceive && (
                <Button
                  variant="default"
                  size={touch ? 'lg' : 'sm'}
                  leftSection={<IconUserDollar size={18} stroke={1.75} />}
                  rightSection={touch ? null : <Kbd size="xs">F10</Kbd>}
                  onClick={() => {
                    setReceiving(true);
                  }}
                >
                  {t('cash.receiveCredit')}
                </Button>
              )}
            </div>
          </div>
          <dl className={classes.rows}>
            {rows.map(([label, amount, sign]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="hs-num">
                  {amount > 0 && sign ? `${sign} ` : ''}
                  {npr(amount)}
                </dd>
              </div>
            ))}
          </dl>
          {canClose && (
            <div className={classes.closeBar}>
              {blocked && (
                <Text size="sm" c={hs('text2')} className={classes.final}>
                  {t(`cash.${blocked}`)}
                </Text>
              )}
              <Button
                size={touch ? 'lg' : 'sm'}
                disabled={blocked !== null}
                leftSection={<IconCalendarCheck size={18} stroke={1.75} />}
                rightSection={touch ? null : <Kbd size="xs">F8</Kbd>}
                onClick={() => {
                  setClosing(true);
                }}
              >
                {t('cash.closeTitle')}
              </Button>
            </div>
          )}
        </Card>
        <Card padding="lg">
          <Text size="sm" c={hs('text2')}>
            {t('cash.qr')}
          </Text>
          <MoneyText value={s.qrNpr} className={classes.kpi} c={hs('text')} />
          <Text size="sm" c={hs('text2')}>
            {t('cash.qrHelp', { taken: npr(s.qrSalesNpr), back: npr(s.qrRefundsNpr) })}
            {s.creditReceivedQrNpr > 0 &&
              ` ${t('cash.qrCreditHelp', { amount: npr(s.creditReceivedQrNpr) })}`}
          </Text>
          <Text size="sm" c={hs('text2')} mt="lg">
            {t('cash.bills')}
          </Text>
          <Text className={`${classes.kpi} hs-num`} c={hs('text')}>
            {digits(s.bills)}
          </Text>
          {s.lateBills > 0 && (
            <Text size="sm" c={hs('text2')}>
              {t('cash.lateBills', { count: s.lateBills })}
            </Text>
          )}
          {s.creditSalesNpr > 0 && (
            <Text size="sm" c={hs('text2')}>
              {t('cash.creditSalesHelp', { amount: npr(s.creditSalesNpr) })}
            </Text>
          )}
        </Card>
      </div>

      <Card padding={0}>
        <Title order={2} size="h5" px="md" pt="md" pb="sm">
          {t('cash.movements')}
        </Title>
        {list.length === 0 ? (
          <Text size="sm" c={hs('text2')} px="md" pb="md">
            {t('cash.noMovements')}
          </Text>
        ) : (
          <ul className={classes.list}>
            {list.map((m) => (
              <li key={m.id} className={classes.movement}>
                <div>
                  <Text size="sm" fw={600}>
                    {m.note}
                  </Text>
                  <Text size="sm" c={hs('text2')}>
                    <span className="hs-num">
                      {formatTime(new Date(m.occurredAt), { nepaliDigits })}
                    </span>
                    {' · '}
                    {m.label}
                    {m.by && ` · ${m.by}`}
                  </Text>
                </div>
                <Stack gap={2} align="flex-end">
                  <Text size="sm" fw={600} className="hs-num">
                    {m.sign}&nbsp;
                    {npr(m.amountNpr)}
                  </Text>
                  {m.waiting && (
                    <Badge variant="light" color="teal" size="sm">
                      {t('cash.waiting')}
                    </Badge>
                  )}
                </Stack>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {closing && server && (
        <CloseDayDialog
          day={server}
          onClose={() => {
            setClosing(false);
          }}
          onStale={props.onStale}
          onClosed={(closed) => {
            setClosing(false);
            props.onClosed(closed);
          }}
        />
      )}
      {receiving && (
        <ReceiveCreditDialog
          registerId={register.id}
          canAddCustomers={props.canAddCustomers}
          onClose={() => {
            setReceiving(false);
          }}
          onSave={(payment) => {
            setReceiving(false);
            void savePayment(deviceDb, payment).then(() => {
              notifications.show({ message: t('cash.receivedSaved'), withCloseButton: false });
            });
          }}
        />
      )}
      {moving && (
        <MoveCashDialog
          kind={moving}
          onClose={() => {
            setMoving(null);
          }}
          onSave={(amountNpr, note, whatFor) => {
            setMoving(null);
            void saveCashStep(deviceDb, {
              registerId: register.id,
              kind: moving,
              dayUuid: view.dayUuid,
              amountNpr,
              note,
              whatFor,
            });
          }}
        />
      )}
    </>
  );
}

/** Days already closed on this counter, the last first; each opens its printable summary. */
function EarlierDays({ registerId, onOpen }: { registerId: string; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const pages = useDayPages(registerId);
  const days = pages.data?.pages.flatMap((p) => p.results) ?? [];

  return (
    <Card padding={0}>
      <Title order={2} size="h5" px="md" pt="md" pb="sm">
        {t('cash.earlier')}
      </Title>
      {pages.isPending ? (
        <Skeleton h="4rem" mx="md" mb="md" />
      ) : pages.isError ? (
        <Stack px="md" pb="md">
          <ErrorAlert>{t(`errors.${pages.error.code}`)}</ErrorAlert>
        </Stack>
      ) : days.length === 0 ? (
        <Text size="sm" c={hs('text2')} px="md" pb="md">
          {t('cash.noEarlier')}
        </Text>
      ) : (
        <>
          {days.map((d) => (
            <EarlierDay
              key={d.id}
              day={d}
              onOpen={() => {
                onOpen(d.id);
              }}
            />
          ))}
          {pages.hasNextPage && (
            <Group justify="center" p="sm">
              <Button
                variant="default"
                loading={pages.isFetchingNextPage}
                onClick={() => void pages.fetchNextPage()}
              >
                {t('cash.more')}
              </Button>
            </Group>
          )}
        </>
      )}
    </Card>
  );
}

function EarlierDay({ day, onOpen }: { day: CashDayRow; onOpen: () => void }) {
  const { t } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const npr = (amount: number) => formatNpr(amount, { nepaliDigits });
  const cash = differenceOf(day.countedCashNpr, day.expectedCashNpr);
  const qr = differenceOf(day.qrMerchantNpr, day.qrNpr);
  const off = [
    cash.kind !== 'match' && t(`cash.${cash.kind}`, { amount: npr(cash.amountNpr) }),
    qr.kind !== 'match' && t(`cash.qr_${qr.kind}`, { amount: npr(qr.amountNpr) }),
  ].filter(Boolean);

  return (
    <UnstyledButton className={classes.dayRow} onClick={onOpen}>
      <div>
        <Text size="sm" fw={600}>
          <DateText value={day.closedAt} inherit />
        </Text>
        <Text size="sm" c={hs('text2')}>
          <span className="hs-num">
            {formatTime(new Date(day.openedAt), { nepaliDigits })}–
            {formatTime(new Date(day.closedAt), { nepaliDigits })}
          </span>
          {day.closedBy && ` · ${t('cash.closedBy', { name: day.closedBy })}`}
        </Text>
      </div>
      <Stack gap={2} align="flex-end">
        <Text size="sm" fw={600} className="hs-num">
          {t('cash.countedAmount', { amount: npr(day.countedCashNpr) })}
        </Text>
        {off.length === 0 ? (
          <Badge variant="light" color="sage" size="sm">
            {t('cash.matches')}
          </Badge>
        ) : (
          off.map((text) => (
            <Badge key={String(text)} variant="light" color="maroon" size="sm">
              {text}
            </Badge>
          ))
        )}
      </Stack>
    </UnstyledButton>
  );
}
