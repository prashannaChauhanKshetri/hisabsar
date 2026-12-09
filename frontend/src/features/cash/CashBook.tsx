import { Modal, Skeleton, Stack, Table, Text, Title } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getCashBookExportUrl, useCashBook, useCashBookDay } from '@/api/hisabsar';
import type { BookRow, Step, SupplierPaid } from '@/api/model';
import { hs } from '@/app/tokens';
import { isNegative, useFigure } from '@/components/report/figures';
import { ReportFrame, type ReportView } from '@/components/report/ReportFrame';
import { type ReportColumn, ReportTable } from '@/components/report/ReportTable';
import type { Period } from '@/components/report/use-period';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { API_BASE } from '@/lib/api-client';
import { formatDate, formatTime, noonInNepal } from '@/lib/calendar';
import { usePreferences } from '@/lib/preferences';

import classes from './cash.module.css';

interface CashBookProps {
  period: Period;
  controls: ReactNode;
  shopName: string;
}

/** 2F: every counter-day of the period, oldest first, and what was paid to suppliers apart. */
export function CashBook({ period, controls, shopName }: CashBookProps) {
  const { t, i18n } = useTranslation();
  const { calendarDisplay, language, nepaliDigits } = usePreferences();
  const [opened, setOpened] = useState<BookRow | null>(null);
  const query = useCashBook(period.days, {
    query: { enabled: period.valid, placeholderData: (previous) => previous },
  });
  const day = (iso: string) =>
    formatDate(noonInNepal(iso), calendarDisplay, { language, nepaliDigits });

  const data = query.data;
  const money = (
    key: string,
    label: string,
    value: (r: BookRow) => number | null,
    more: Partial<ReportColumn<BookRow>> = {},
  ): ReportColumn<BookRow> => ({ key, label, kind: 'money', value, ...more });
  const columns: ReportColumn<BookRow>[] = [
    money('float', t('cashBook.float'), (r) => r.floatNpr, { from: 'xxl', noTotal: true }),
    money('sales', t('cashBook.cashSales'), (r) => r.cashSalesNpr),
    money('back', t('cashBook.cashRefunds'), (r) => r.cashRefundsNpr, { from: 'xl' }),
    money('credit', t('cashBook.creditReceived'), (r) => r.creditReceivedCashNpr, { from: 'xl' }),
    money('in', t('cashBook.cashIn'), (r) => r.cashInNpr, { from: 'xxl' }),
    money('out', t('cashBook.cashOut'), (r) => r.cashOutNpr, { from: 'xxl' }),
    money('expenses', t('cashBook.expenses'), (r) => r.expensesNpr, { from: 'xl' }),
    money('expected', t('cashBook.expected'), (r) => r.expectedCashNpr, {
      from: 'md',
      noTotal: true,
    }),
    money('counted', t('cashBook.counted'), (r) => r.countedCashNpr, {
      lead: true,
      noTotal: true,
    }),
    money('difference', t('cashBook.difference'), (r) => r.differenceNpr),
    money('left', t('cashBook.left'), (r) => r.leftNpr, { from: 'sm' }),
  ];
  // Only the figures that add up: the rest of the total row stays blank.
  const total: BookRow | null = data
    ? {
        id: '',
        day: '',
        registerCode: '',
        status: 'CLOSED',
        floatNpr: 0,
        expectedCashNpr: 0,
        countedCashNpr: null,
        cashReason: '',
        closedBy: '',
        ...data.total,
      }
    : null;
  const counters = new Set(data?.rows.map((r) => r.registerCode)).size;
  const view: ReportView<BookRow> | null =
    data && total
      ? {
          heading: t('cashBook.day'),
          columns,
          rows: data.rows,
          total,
          rowKey: (r) => r.id,
          rowLabel: (r) => (counters > 1 ? `${day(r.day)} · ${r.registerCode}` : day(r.day)),
          rowDetail: (r) => {
            if (r.status === 'OPEN') return t('cashBook.openNow');
            const by = t('cashBook.closedBy', { name: r.closedBy });
            return r.cashReason ? `${by} · ${r.cashReason}` : by;
          },
          onRowOpen: setOpened,
          note: t('cashBook.note'),
          empty: data.rows.length === 0 && data.supplierPayments.length === 0,
          emptyTitle: t('cashBook.emptyTitle'),
          emptyBody: t('cashBook.emptyBody'),
        }
      : null;

  const calendar = calendarDisplay === 'ad' ? 'ad' : 'bs';
  return (
    <>
      <ReportFrame
        title={t('cashBook.title')}
        controls={controls}
        query={query}
        view={view}
        excelHref={
          period.valid
            ? `${API_BASE}${getCashBookExportUrl({ ...period.days, calendar, language: i18n.language === 'ne' ? 'ne' : 'en' })}`
            : null
        }
        below={
          data && (
            <SupplierPayments
              rows={data.supplierPayments}
              totalNpr={data.supplierPaymentsNpr}
              periodText={period.periodText}
            />
          )
        }
        shopName={shopName}
        periodText={period.periodText}
        problem={period.problem}
      />
      {opened && (
        <DayDialog
          row={opened}
          title={day(opened.day)}
          onClose={() => {
            setOpened(null);
          }}
        />
      )}
    </>
  );
}

/** What was paid to suppliers in the period: never from the drawer (Q4, Q9), so listed apart. */
function SupplierPayments({
  rows,
  totalNpr,
  periodText,
}: {
  rows: SupplierPaid[];
  totalNpr: number;
  periodText: string;
}) {
  const { t } = useTranslation();
  const { calendarDisplay, language, nepaliDigits } = usePreferences();
  const day = (iso: string) =>
    formatDate(noonInNepal(iso), calendarDisplay, { language, nepaliDigits });
  const title = t('cashBook.suppliersTitle');
  return (
    <section aria-labelledby="supplier-payments" className={classes.below}>
      <Title order={3} size="h5" id="supplier-payments">
        {title}
      </Title>
      <Text size="sm" c={hs('text2')} mb="sm">
        {t('cashBook.suppliersHelp')}
      </Text>
      {rows.length === 0 ? (
        <Text size="sm">{t('cashBook.suppliersNone')}</Text>
      ) : (
        <ReportTable<SupplierPaid>
          caption={`${title}, ${periodText}`}
          heading={t('cashBook.supplier')}
          columns={[
            {
              key: 'amount',
              label: t('cashBook.amount'),
              kind: 'money',
              value: (r) => r.amountNpr,
              lead: true,
            },
          ]}
          rows={rows}
          total={{
            id: '',
            paidOn: '',
            supplier: '',
            method: 'CASH',
            note: '',
            amountNpr: totalNpr,
          }}
          rowKey={(r) => r.id}
          rowLabel={(r) => r.supplier}
          rowDetail={(r) =>
            [day(r.paidOn), t(`purchases.methods.${r.method}`), r.note].filter(Boolean).join(' · ')
          }
        />
      )}
    </section>
  );
}

/** A counter-day's cash steps in time order, with what the drawer should hold after each. */
function DayDialog({ row, title, onClose }: { row: BookRow; title: string; onClose: () => void }) {
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 36em)');
  const figure = useFigure();
  const query = useCashBookDay(row.id);
  const what = (step: Step) => {
    const kind = t(`cashBook.step_${step.kind}`);
    const group = step.whatFor ? t(`cash.whatFor_${step.whatFor}`) : '';
    return [kind, step.detail, group].filter(Boolean).join(' · ');
  };
  return (
    <Modal
      opened
      onClose={onClose}
      fullScreen={phone}
      size="lg"
      title={t('cashBook.dayTitle', { day: title, counter: row.registerCode })}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      {query.isPending ? (
        <Stack gap="xs" aria-busy>
          <Skeleton h="1.5rem" />
          <Skeleton h="1.5rem" />
          <Skeleton h="1.5rem" />
        </Stack>
      ) : query.isError ? (
        <ErrorAlert>{t('routeError.body')}</ErrorAlert>
      ) : (
        <Table verticalSpacing="xs" className={classes.steps}>
          <caption className={classes.srOnly}>{t('cashBook.stepsCaption')}</caption>
          <Table.Thead>
            <Table.Tr>
              <Table.Th scope="col">{t('cashBook.what')}</Table.Th>
              <Table.Th scope="col" className={classes.num}>
                {t('cashBook.amount')}
              </Table.Th>
              <Table.Th scope="col" className={classes.num}>
                {t('cashBook.running')}
              </Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {query.data.steps.map((step, n) => (
              <Table.Tr key={`${step.at}-${String(n)}`}>
                <Table.Td>
                  <Text size="sm">{what(step)}</Text>
                  <Text size="xs" c={hs('text2')}>
                    {formatTime(new Date(step.at), { nepaliDigits })}
                  </Text>
                </Table.Td>
                <Table.Td
                  className={`${classes.num} hs-num`}
                  data-negative={isNegative(step.amountNpr)}
                >
                  {figure('money', step.amountNpr)}
                </Table.Td>
                <Table.Td className={`${classes.num} hs-num`}>
                  {figure('money', step.runningNpr)}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
          {row.countedCashNpr !== null && (
            <Table.Tfoot>
              <Table.Tr>
                <Table.Th scope="row">
                  {t('cashBook.countedAtClose')}
                  {row.cashReason && (
                    <Text size="xs" c={hs('text2')} fw={400}>
                      {row.cashReason}
                    </Text>
                  )}
                </Table.Th>
                <Table.Td
                  className={`${classes.num} hs-num`}
                  data-negative={isNegative(row.differenceNpr)}
                >
                  {figure('money', row.differenceNpr)}
                </Table.Td>
                <Table.Td className={`${classes.num} hs-num`}>
                  {figure('money', row.countedCashNpr)}
                </Table.Td>
              </Table.Tr>
            </Table.Tfoot>
          )}
        </Table>
      )}
    </Modal>
  );
}
