import { Badge, Button, Card, Group, Kbd, Skeleton, Stack, Text, Title } from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import {
  IconCashMinus,
  IconCashPlus,
  IconDeviceDesktop,
  IconLock,
  IconReceipt2,
} from '@tabler/icons-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCashDay } from '@/api/hisabsar';
import type { CashMovement, CashMovementKind } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { EmptyState } from '@/components/ui/EmptyState';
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
import { usePreferences } from '@/lib/preferences';

import classes from './cash.module.css';
import { type DayView, dayView } from './day';
import { MoveCashDialog } from './MoveCashDialog';

/** Cash & Day close (plan §12.7.9, 1E): the counter's drawer, today. */
export function CashScreen({ canUse }: { canUse: boolean }) {
  const { t } = useTranslation();
  const register = useDevice((s) => s.register);
  return (
    <>
      <PageHeader title={t('nav.cash')} />
      {!canUse ? (
        <EmptyState
          icon={IconLock}
          title={t('cash.notAllowedTitle')}
          description={t('cash.notAllowedBody')}
        />
      ) : register ? (
        <Drawer register={register} />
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

function Drawer({ register }: { register: DeviceRegister }) {
  const { t } = useTranslation();
  const day = useCashDay({ registerId: register.id });
  const cached = useCashDayCache((s) => s.known[register.id]);
  const remember = useCashDayCache((s) => s.remember);
  const steps = useLiveQuery(
    () => deviceDb.cashOutbox.where('registerId').equals(register.id).sortBy('createdAt'),
    [register.id],
  );
  const waiting = steps?.filter((s) => s.status === 'pending').length ?? 0;
  const { refetch } = day;

  useEffect(() => {
    if (day.data) remember(register.id, day.data.day);
  }, [day.data, register.id, remember]);
  // A step was sent (or a new one waits): the server's figures change with it.
  useEffect(() => {
    void refetch();
  }, [waiting, refetch]);

  if (steps === undefined || (day.isPending && !cached)) {
    return <Skeleton h="20rem" radius="lg" />;
  }
  const server = day.data ? day.data.day : (cached?.day ?? null);
  const view = dayView(server, steps);
  const refused = steps.filter((s) => s.status === 'refused');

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
      {view ? (
        <OpenDay
          view={view}
          register={register}
          movements={server?.movements ?? []}
          staleSince={day.isError ? (cached?.at ?? null) : null}
        />
      ) : (
        <StartDay register={register} />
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
  register: DeviceRegister;
  movements: CashMovement[];
  /** The server could not be reached: its figures are from this time (ISO). */
  staleSince: string | null;
}

const KINDS: { kind: CashMovementKind; key: string; icon: typeof IconCashPlus }[] = [
  { kind: 'CASH_IN', key: 'F6', icon: IconCashPlus },
  { kind: 'CASH_OUT', key: 'F7', icon: IconCashMinus },
  { kind: 'EXPENSE', key: 'F9', icon: IconReceipt2 },
];

function OpenDay({ view, register, movements, staleSince }: OpenDayProps) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const npr = (amount: number) => formatNpr(amount, { nepaliDigits });
  const [moving, setMoving] = useState<CashMovementKind | null>(null);
  const s = view.summary;
  useHotkeys(
    KINDS.map(({ kind, key }) => [
      key,
      () => {
        setMoving(kind);
      },
    ]),
  );

  const rows: [string, number, '+' | '−' | ''][] = [
    [t('cash.floatRow'), s.floatNpr, ''],
    [t('cash.cashSales'), s.cashSalesNpr, '+'],
    [t('cash.cashRefunds'), s.cashRefundsNpr, '−'],
    [t('cash.CASH_IN'), s.cashInNpr, '+'],
    [t('cash.CASH_OUT'), s.cashOutNpr, '−'],
    [t('cash.EXPENSE'), s.expensesNpr, '−'],
  ];
  const list = [
    ...movements.map((m) => ({ ...m, waiting: false })),
    ...view.pending.map((p) => ({
      id: p.clientUuid,
      kind: p.step.kind as CashMovementKind,
      amountNpr: p.step.amountNpr,
      note: p.step.note ?? '',
      occurredAt: p.step.at,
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
          <Text size="sm">{t('cash.stale', { time: formatTime(new Date(staleSince)) })}</Text>
        )
      )}
      <div className={classes.grid}>
        <Card padding="lg">
          <Text size="sm" c={hs('text2')}>
            {view.openedBy
              ? t('cash.openSinceBy', {
                  time: formatTime(new Date(view.openedAt)),
                  name: view.openedBy,
                })
              : t('cash.openSince', { time: formatTime(new Date(view.openedAt)) })}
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
        </Card>
        <Card padding="lg">
          <Text size="sm" c={hs('text2')}>
            {t('cash.qr')}
          </Text>
          <MoneyText value={s.qrNpr} className={classes.kpi} c={hs('text')} />
          <Text size="sm" c={hs('text2')}>
            {t('cash.qrHelp', { taken: npr(s.qrSalesNpr), back: npr(s.qrRefundsNpr) })}
          </Text>
          <Text size="sm" c={hs('text2')} mt="lg">
            {t('cash.bills')}
          </Text>
          <Text className={`${classes.kpi} hs-num`} c={hs('text')}>
            {s.bills}
          </Text>
          {s.lateBills > 0 && (
            <Text size="sm" c={hs('text2')}>
              {t('cash.lateBills', { count: s.lateBills })}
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
                    <span className="hs-num">{formatTime(new Date(m.occurredAt))}</span>
                    {' · '}
                    {t(`cash.${m.kind}`)}
                    {m.by && ` · ${m.by}`}
                  </Text>
                </div>
                <Stack gap={2} align="flex-end">
                  <Text size="sm" fw={600} className="hs-num">
                    {m.kind === 'CASH_IN' ? '+ ' : '− '}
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

      {moving && (
        <MoveCashDialog
          kind={moving}
          onClose={() => {
            setMoving(null);
          }}
          onSave={(amountNpr, note) => {
            setMoving(null);
            void saveCashStep(deviceDb, {
              registerId: register.id,
              kind: moving,
              dayUuid: view.dayUuid,
              amountNpr,
              note,
            });
          }}
        />
      )}
    </>
  );
}
