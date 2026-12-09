import { Card, Group, SegmentedControl, Table, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { DayPoint } from '@/api/model';
import { hs } from '@/app/tokens';
import { BarChart } from '@/components/ui/BarChart';
import { MoneyText } from '@/components/ui/MoneyText';
import { adToBs, formatDate, type CalendarDate } from '@/lib/calendar';
import { toNepaliDigits } from '@/lib/digits';
import { formatNpr } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import classes from './home.module.css';

function parseDay(day: string): CalendarDate {
  const [year = 0, month = 0, date = 0] = day.split('-').map(Number);
  return { year, month, day: date };
}

/** Noon in Nepal on that day: safely inside it for the date formatters. */
function noonOf(day: string): Date {
  return new Date(`${day}T12:00:00+05:45`);
}

/**
 * Sales by day as columns (one series, so no legend: the title names it). Hover or tap a column for
 * the day's figures; "Table" shows every value as text, for screen readers and for reading exactly.
 */
export function SalesTrend({ points }: { points: DayPoint[] }) {
  const { t } = useTranslation();
  const { calendarDisplay, language, nepaliDigits } = usePreferences();
  const [view, setView] = useState('chart');
  const options = { language, nepaliDigits };
  const digits = (text: string) => (nepaliDigits ? toNepaliDigits(text) : text);

  const dayLabel = (day: string) => {
    const date = parseDay(day);
    return digits(String(calendarDisplay === 'ad' ? date.day : adToBs(date).day));
  };

  const best = points.reduce<DayPoint | undefined>(
    (found, p) => (found === undefined || p.salesNpr > found.salesNpr ? p : found),
    undefined,
  );
  const summary =
    best && best.salesNpr > 0
      ? t('home.trendSummary', {
          amount: formatNpr(best.salesNpr, { nepaliDigits }),
          day: formatDate(noonOf(best.day), calendarDisplay, options),
        })
      : t('home.trendEmpty');

  return (
    <Card padding="lg" className={classes.trendCard}>
      <Group justify="space-between" mb="md" wrap="nowrap">
        <Title order={2} size="h5">
          {t('home.trend')}
        </Title>
        <SegmentedControl
          size="xs"
          aria-label={t('home.showAs')}
          data={[
            { value: 'chart', label: t('home.chart') },
            { value: 'table', label: t('home.table') },
          ]}
          value={view}
          onChange={setView}
        />
      </Group>

      {view === 'table' ? (
        <Table.ScrollContainer
          minWidth={0}
          maxHeight="16rem"
          scrollAreaProps={{ viewportProps: { tabIndex: 0, 'aria-label': t('home.trend') } }}
        >
          <Table striped={false} highlightOnHover={false} stickyHeader>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('home.day')}</Table.Th>
                <Table.Th className={classes.numeric}>{t('home.bills')}</Table.Th>
                <Table.Th className={classes.numeric}>{t('home.sales')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {[...points].reverse().map((p) => (
                <Table.Tr key={p.day}>
                  <Table.Td>{formatDate(noonOf(p.day), calendarDisplay, options)}</Table.Td>
                  <Table.Td className={`${classes.numeric} hs-num`}>
                    {digits(String(p.bills))}
                  </Table.Td>
                  <Table.Td className={classes.numeric}>
                    <MoneyText value={p.salesNpr} size="sm" />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      ) : (
        <BarChart
          summary={summary}
          bars={points.map((p) => ({
            key: p.day,
            axis: dayLabel(p.day),
            valueNpr: p.salesNpr,
            detail: `${formatDate(noonOf(p.day), calendarDisplay, options)} · ${t('home.billCount', { count: p.bills })}`,
          }))}
        />
      )}
      <Text size="xs" c={hs('text2')} mt="sm">
        {summary}
      </Text>
    </Card>
  );
}
