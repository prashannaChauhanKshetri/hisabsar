import { Card, Group, SegmentedControl, Table, Text, Title, Tooltip } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { DayPoint } from '@/api/model';
import { hs } from '@/app/tokens';
import { MoneyText } from '@/components/ui/MoneyText';
import { adToBs, formatDate, type CalendarDate } from '@/lib/calendar';
import { toNepaliDigits } from '@/lib/digits';
import { formatNpr, formatRupees } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import classes from './home.module.css';
import { niceCeiling } from './periods';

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

  const values = points.map((p) => p.salesNpr);
  const top = niceCeiling(Math.max(0, ...values));
  const bottom = -niceCeiling(-Math.min(0, ...values));
  const range = top - bottom;
  const zero = range > 0 ? (-bottom / range) * 100 : 0;
  const ticks = [top, top / 2, 0, ...(bottom < 0 ? [bottom] : [])];
  const every = points.length <= 10 ? 1 : 5; // counted back from the last day, so it is labelled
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
        <div className={classes.chart} role="img" aria-label={summary}>
          <div className={classes.ticks} aria-hidden>
            {ticks.map((tick) => (
              <span
                key={tick}
                className="hs-num"
                style={{ bottom: `${range > 0 ? ((tick - bottom) / range) * 100 : 0}%` }}
              >
                {formatRupees(tick, { nepaliDigits })}
              </span>
            ))}
          </div>
          <div className={classes.plot}>
            {ticks.map((tick) => (
              <div
                key={tick}
                className={tick === 0 ? classes.baseline : classes.gridline}
                style={{ bottom: `${range > 0 ? ((tick - bottom) / range) * 100 : 0}%` }}
              />
            ))}
            {points.map((p) => {
              const height = range > 0 ? (Math.abs(p.salesNpr) / range) * 100 : 0;
              return (
                <Tooltip
                  key={p.day}
                  events={{ hover: true, focus: false, touch: true }}
                  label={
                    <div className={classes.tip}>
                      <Text size="sm" fw={700} className="hs-num" inherit>
                        {formatNpr(p.salesNpr, { nepaliDigits })}
                      </Text>
                      <Text size="xs" inherit>
                        {formatDate(noonOf(p.day), calendarDisplay, options)}
                        {' · '}
                        {t('home.billCount', { count: p.bills })}
                      </Text>
                    </div>
                  }
                >
                  <div className={classes.slot}>
                    {p.salesNpr !== 0 && (
                      <div
                        className={p.salesNpr > 0 ? classes.bar : classes.barBelow}
                        style={
                          p.salesNpr > 0
                            ? { bottom: `${zero}%`, height: `${height}%` }
                            : { top: `${100 - zero}%`, height: `${height}%` }
                        }
                      />
                    )}
                  </div>
                </Tooltip>
              );
            })}
          </div>
          <div />
          <div className={classes.days} aria-hidden>
            {points.map((p, i) => (
              <span key={p.day} className="hs-num">
                {(points.length - 1 - i) % every === 0 ? dayLabel(p.day) : ''}
              </span>
            ))}
          </div>
        </div>
      )}
      <Text size="xs" c={hs('text2')} mt="sm">
        {summary}
      </Text>
    </Card>
  );
}
