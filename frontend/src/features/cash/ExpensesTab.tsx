import {
  Button,
  Card,
  Group,
  Kbd,
  Modal,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useHotkeys, useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconPlus } from '@tabler/icons-react';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  getCashBookQueryKey,
  getExpensesExportUrl,
  getExpensesListQueryKey,
  useExpensesAdd,
  useExpensesList,
  useExpensesReverse,
} from '@/api/hisabsar';
import type { ExpenseInPaidFromEnum, ExpenseRow, Expenses, WhatForEnum } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { useFigure } from '@/components/report/figures';
import { ReportFrame, type ReportView } from '@/components/report/ReportFrame';
import type { Period } from '@/components/report/use-period';
import { DayInput } from '@/components/ui/DayInput';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { MoneyText } from '@/components/ui/MoneyText';
import { API_BASE } from '@/lib/api-client';
import { formatDate, isoDay, nepalDateOf, noonInNepal } from '@/lib/calendar';
import { usePreferences } from '@/lib/preferences';

import classes from './cash.module.css';
import { PAID_FROM, WHAT_FOR } from './expenses';

interface ExpensesTabProps {
  period: Period;
  controls: ReactNode;
  shopName: string;
}

function expensesChanged(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: getExpensesListQueryKey() });
  void queryClient.invalidateQueries({ queryKey: getCashBookQueryKey() });
}

/** 2F: every expense of the period, from a drawer or outside it, newest first; totals by what for. */
export function ExpensesTab({ period, controls, shopName }: ExpensesTabProps) {
  const { t, i18n } = useTranslation();
  const { calendarDisplay, language, nepaliDigits } = usePreferences();
  const [adding, setAdding] = useState(false);
  const [opened, setOpened] = useState<ExpenseRow | null>(null);
  const touch = useTouchMode();
  useHotkeys([
    [
      'F9',
      () => {
        setAdding(true);
      },
    ],
  ]);
  const query = useExpensesList(period.days, {
    query: { enabled: period.valid, placeholderData: (previous) => previous },
  });
  const day = (iso: string) =>
    formatDate(noonInNepal(iso), calendarDisplay, { language, nepaliDigits });
  const whatFor = (r: { whatFor: string }) =>
    r.whatFor ? t(`cash.whatFor_${r.whatFor as WhatForEnum}`) : t('cash.whatForNone');

  const paidFrom = (r: ExpenseRow) =>
    r.paidFrom === 'DRAWER'
      ? t('expenses.fromDrawer', { counter: r.registerCode })
      : t(`expenses.paidFrom_${r.paidFrom}`);

  const data = query.data;
  const view: ReportView<ExpenseRow> | null = data
    ? {
        heading: t('expenses.expense'),
        columns: [
          {
            key: 'amount',
            label: t('expenses.amount'),
            kind: 'money',
            value: (r) => r.amountNpr,
            lead: true,
          },
        ],
        rows: data.rows,
        total: { ...EMPTY_ROW, amountNpr: data.totalNpr },
        rowKey: (r) => r.id,
        rowLabel: (r) => r.note || whatFor(r),
        rowDetail: (r) => {
          const parts = [day(r.day), whatFor(r), paidFrom(r)];
          if (r.reversedAt) parts.push(t('expenses.reversedBecause', { reason: r.reverseReason }));
          return parts.join(' · ');
        },
        rowStruck: (r) => r.reversedAt !== null,
        onRowOpen: setOpened,
        note: t('expenses.note'),
        empty: data.rows.length === 0,
        emptyTitle: t('expenses.emptyTitle'),
        emptyBody: t('expenses.emptyBody'),
      }
    : null;
  const calendar = calendarDisplay === 'ad' ? 'ad' : 'bs';
  return (
    <>
      <ReportFrame
        title={t('expenses.title')}
        controls={
          <>
            {controls}
            <Button
              leftSection={<IconPlus size={18} stroke={1.75} />}
              rightSection={touch ? null : <Kbd size="xs">F9</Kbd>}
              onClick={() => {
                setAdding(true);
              }}
            >
              {t('expenses.add')}
            </Button>
          </>
        }
        query={query}
        view={view}
        chart={data && data.byWhatFor.length > 0 ? <ByWhatFor data={data} /> : undefined}
        excelHref={
          period.valid
            ? `${API_BASE}${getExpensesExportUrl({ ...period.days, calendar, language: i18n.language === 'ne' ? 'ne' : 'en' })}`
            : null
        }
        shopName={shopName}
        periodText={period.periodText}
        problem={period.problem}
      />
      {adding && (
        <AddExpenseDialog
          onClose={() => {
            setAdding(false);
          }}
        />
      )}
      {opened && (
        <ExpenseDialog
          expense={opened}
          title={opened.note || whatFor(opened)}
          detail={`${day(opened.day)} · ${whatFor(opened)} · ${paidFrom(opened)}`}
          onClose={() => {
            setOpened(null);
          }}
        />
      )}
    </>
  );
}

const EMPTY_ROW: ExpenseRow = {
  id: '',
  day: '',
  paidFrom: 'DRAWER',
  whatFor: '',
  amountNpr: 0,
  note: '',
  registerCode: '',
  by: '',
  reversedAt: null,
  reversedBy: '',
  reverseReason: '',
};

/** Totals by what for, largest first: a bar each, all one colour, the amount beside it. */
function ByWhatFor({ data }: { data: Expenses }) {
  const { t } = useTranslation();
  const figure = useFigure();
  const largest = Math.max(...data.byWhatFor.map((g) => g.amountNpr), 1);
  const title = t('expenses.byWhatFor');
  return (
    <Card className={classes.groups}>
      <Title order={3} size="h6" mb="sm" id="by-what-for">
        {title}
      </Title>
      <ul className={classes.groupList} aria-labelledby="by-what-for">
        {data.byWhatFor.map((g) => {
          const name = g.whatFor ? t(`cash.whatFor_${g.whatFor}`) : t('cash.whatForNone');
          return (
            <li key={g.whatFor || 'none'} className={classes.groupRow}>
              <Text size="sm">{name}</Text>
              <div
                className={classes.bar}
                style={{ width: `${String((g.amountNpr / largest) * 100)}%` }}
                aria-hidden
              />
              <Text size="sm" fw={600} className="hs-num">
                {figure('money', g.amountNpr)}
              </Text>
            </li>
          );
        })}
      </ul>
      <dl className={classes.groupTotals}>
        {(
          [
            ['expenses.fromDrawers', data.drawerNpr],
            ['expenses.outsideDrawers', data.outsideNpr],
            ['expenses.total', data.totalNpr],
          ] as const
        ).map(([key, value]) => (
          <div key={key}>
            <Text component="dt" size="xs" c={hs('text2')}>
              {t(key)}
            </Text>
            <Text component="dd" m={0} fw={600} className="hs-num">
              {figure('money', value)}
            </Text>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** An expense paid outside the drawer (Q20): it never changes Day close. */
function AddExpenseDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const phone = useMediaQuery('(max-width: 36em)');
  const queryClient = useQueryClient();
  const add = useExpensesAdd();
  // Made once per dialog: pressing Save twice, or a retry after a lost answer, saves once.
  const [clientUuid] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState<number | null>(null);
  const [paidFrom, setPaidFrom] = useState<ExpenseInPaidFromEnum>('BANK');
  const [whatFor, setWhatFor] = useState<WhatForEnum | null>(null);
  const [spentOn, setSpentOn] = useState(() => isoDay(nepalDateOf(new Date())));
  const [note, setNote] = useState('');

  const submit = () => {
    if (!amount) return;
    add.mutate(
      {
        data: {
          clientUuid,
          amountNpr: amount,
          paidFrom,
          whatFor: whatFor ?? '',
          spentOn,
          note: note.trim(),
        },
      },
      {
        onSuccess: () => {
          expensesChanged(queryClient);
          notifications.show({ message: t('expenses.added'), withCloseButton: false });
          onClose();
        },
      },
    );
  };

  return (
    <Modal
      opened
      onClose={onClose}
      fullScreen={phone}
      title={t('expenses.addTitle')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Stack gap="md">
          <MoneyInput
            data-autofocus
            required
            label={t('expenses.amount')}
            value={amount}
            onChange={setAmount}
          />
          <Stack gap={4}>
            <Text fw={500} size={touch ? 'md' : 'sm'} id="expense-paid-from">
              {t('expenses.paidFrom')}
            </Text>
            <SegmentedControl
              aria-labelledby="expense-paid-from"
              fullWidth
              data={PAID_FROM.map((value) => ({ value, label: t(`expenses.paidFrom_${value}`) }))}
              value={paidFrom}
              onChange={(value) => {
                setPaidFrom(value);
              }}
            />
          </Stack>
          <Select
            clearable
            label={t('cash.whatFor')}
            placeholder={t('cash.whatForNone')}
            data={WHAT_FOR.map((value) => ({ value, label: t(`cash.whatFor_${value}`) }))}
            value={whatFor}
            onChange={(value) => {
              setWhatFor(WHAT_FOR.find((w) => w === value) ?? null);
            }}
          />
          <DayInput label={t('expenses.paidOn')} value={spentOn} onChange={setSpentOn} required />
          <TextInput
            label={t('cash.note')}
            placeholder={t('expenses.notePlaceholder')}
            maxLength={200}
            value={note}
            onChange={(e) => {
              setNote(e.currentTarget.value);
            }}
          />
          <Text size="sm" c={hs('text2')}>
            {t('expenses.notFromDrawer')}
          </Text>
          {add.error && <ErrorAlert>{t(`errors.${add.error.code}`)}</ErrorAlert>}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('products.cancel')}
            </Button>
            <Button type="submit" disabled={!amount} loading={add.isPending}>
              {t('cash.save')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

/**
 * One expense: who entered it. One paid outside the drawer can be reversed with a reason (Q21); one
 * from a drawer was counted at Day close and stays as it is.
 */
function ExpenseDialog({
  expense,
  title,
  detail,
  onClose,
}: {
  expense: ExpenseRow;
  title: string;
  detail: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const reverse = useExpensesReverse();
  const [reason, setReason] = useState('');
  const canReverse = expense.paidFrom !== 'DRAWER' && expense.reversedAt === null;

  const submit = () => {
    if (!reason.trim()) return;
    reverse.mutate(
      { expenseId: expense.id, data: { reason: reason.trim() } },
      {
        onSuccess: () => {
          expensesChanged(queryClient);
          notifications.show({ message: t('expenses.reversedDone'), withCloseButton: false });
          onClose();
        },
      },
    );
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={title}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Stack gap="md">
          <div>
            <MoneyText
              value={expense.amountNpr}
              fw={700}
              size="xl"
              td={expense.reversedAt ? 'line-through' : undefined}
            />
            <Text size="sm" c={hs('text2')}>
              {detail}
            </Text>
            {expense.by && (
              <Text size="sm" c={hs('text2')}>
                {t('expenses.enteredBy', { name: expense.by })}
              </Text>
            )}
          </div>
          {expense.reversedAt ? (
            <Text size="sm">
              {t('expenses.reversedBy', {
                name: expense.reversedBy,
                reason: expense.reverseReason,
              })}
            </Text>
          ) : canReverse ? (
            <>
              <TextInput
                label={t('expenses.reverseReason')}
                description={t('expenses.reverseHelp')}
                maxLength={200}
                value={reason}
                onChange={(e) => {
                  setReason(e.currentTarget.value);
                }}
              />
              {reverse.error && <ErrorAlert>{t(`errors.${reverse.error.code}`)}</ErrorAlert>}
            </>
          ) : (
            <Text size="sm" c={hs('text2')}>
              {t('expenses.drawerKept')}
            </Text>
          )}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('app.close')}
            </Button>
            {canReverse && (
              <Button
                type="submit"
                color="maroon.6"
                disabled={!reason.trim()}
                loading={reverse.isPending}
              >
                {t('expenses.reverse')}
              </Button>
            )}
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
