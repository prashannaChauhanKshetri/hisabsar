import { Card, Group, Text } from '@mantine/core';
import { IconArrowDownRight, IconArrowUpRight, IconMinus } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import type { Dashboard } from '@/api/model';
import { hs } from '@/app/tokens';
import { MoneyText } from '@/components/ui/MoneyText';
import { toNepaliDigits } from '@/lib/digits';
import { formatNpr } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import classes from './home.module.css';
import { changeOf, type PeriodKey, shareOf } from './periods';

interface KpisProps {
  data: Dashboard;
  period: PeriodKey;
  days: number;
}

/** The period's figures: sales as the hero (gold, notched), then bills, average, cash and QR, profit. */
export function Kpis({ data, period, days }: KpisProps) {
  const { t } = useTranslation();
  const { nepaliDigits } = usePreferences();
  const { totals, previous, profit, stock } = data;
  const digits = (text: string) => (nepaliDigits ? toNepaliDigits(text) : text);
  const total = totals.cashNpr + totals.qrNpr;

  return (
    <div className={classes.kpis}>
      <Card padding="lg" className={classes.hero} bg={hs('primary')}>
        <div className={classes.heroBody}>
          <Text size="sm" fw={600} c={hs('onPrimary')}>
            {t('home.sales')}
          </Text>
          <MoneyText
            value={totals.salesNpr}
            className={classes.heroValue}
            c={hs('onPrimary')}
            mt={4}
          />
          <Delta
            current={totals.salesNpr}
            previous={previous.salesNpr}
            period={period}
            days={days}
            onGold
          />
          {totals.givenBackNpr > 0 && (
            <Text size="sm" c={hs('onPrimary')} mt="xs">
              {t('home.givenBack', { amount: formatNpr(totals.givenBackNpr, { nepaliDigits }) })}
            </Text>
          )}
          <Sparkline values={data.trend.map((p) => p.salesNpr)} />
        </div>
      </Card>

      <Card padding="lg">
        <Text size="sm" c={hs('text2')}>
          {t('home.bills')}
        </Text>
        <Text className={`${classes.kpi} hs-num`} c={hs('text')}>
          {digits(String(totals.bills))}
        </Text>
        <Delta current={totals.bills} previous={previous.bills} period={period} days={days} />
      </Card>

      <Card padding="lg">
        <Text size="sm" c={hs('text2')}>
          {t('home.averageBill')}
        </Text>
        <MoneyText value={totals.averageBillNpr} className={classes.kpi} c={hs('text')} />
        <Delta
          current={totals.averageBillNpr}
          previous={previous.averageBillNpr}
          period={period}
          days={days}
        />
      </Card>

      <Card padding="lg">
        <Text size="sm" c={hs('text2')} mb={4}>
          {t('home.cashAndQr')}
        </Text>
        {/* Two figures, named, with their share: no colour to decode. */}
        <div className={classes.split}>
          <Text span size="sm" c={hs('text2')}>
            {t('home.cash')} · {digits(`${String(shareOf(totals.cashNpr, total))}%`)}
          </Text>
          <MoneyText value={totals.cashNpr} size="sm" fw={600} c={hs('text')} />
        </div>
        <div className={classes.split}>
          <Text span size="sm" c={hs('text2')}>
            {t('home.qr')} · {digits(`${String(shareOf(totals.qrNpr, total))}%`)}
          </Text>
          <MoneyText value={totals.qrNpr} size="sm" fw={600} c={hs('text')} />
        </div>
      </Card>

      {profit ? (
        <Card padding="lg">
          <Text size="sm" c={hs('text2')}>
            {t('home.profit')}
          </Text>
          <MoneyText value={profit.profitNpr} className={classes.kpi} c={hs('text')} />
          <Text size="xs" c={hs('text2')} mt={4}>
            {profit.profitNpr !== 0 && digits(t('home.margin', { percent: profit.marginPercent }))}
          </Text>
          {profit.unknownCostItems > 0 && (
            <Text size="xs" c={hs('warningText')}>
              {digits(t('home.unknownCost', { count: profit.unknownCostItems }))}
            </Text>
          )}
        </Card>
      ) : (
        <Card padding="lg">
          <Text size="sm" c={hs('text2')}>
            {t('home.stock')}
          </Text>
          <Text className={`${classes.kpi} hs-num`} c={hs('text')}>
            {digits(t('home.pieces', { count: stock.units }))}
          </Text>
        </Card>
      )}
    </div>
  );
}

interface DeltaProps {
  current: number;
  previous: number;
  period: PeriodKey;
  days: number;
  /** On the gold hero: dark ink, never green or red on gold (contrast). */
  onGold?: boolean;
}

/** "Up 12% vs yesterday", with an arrow so the direction is not told by colour alone. */
function Delta({ current, previous, period, days, onGold = false }: DeltaProps) {
  const { t } = useTranslation();
  const { nepaliDigits } = usePreferences();
  const change = changeOf(current, previous);
  const compare = t(`home.compare_${period}`, { count: days });
  const quiet = onGold ? hs('onPrimary') : hs('text2');
  if (change === null) {
    return (
      <Text size="xs" c={quiet} mt={4}>
        {t('home.nothingBefore')}
      </Text>
    );
  }
  const Icon =
    change.direction === 'up'
      ? IconArrowUpRight
      : change.direction === 'down'
        ? IconArrowDownRight
        : IconMinus;
  const colour = onGold
    ? hs('onPrimary')
    : change.direction === 'up'
      ? hs('successText')
      : change.direction === 'down'
        ? hs('dangerText')
        : hs('text2');
  const said =
    change.direction === 'same'
      ? t('home.same')
      : t(`home.${change.direction}`, { percent: change.percent });
  const text = `${said} ${compare}`;
  return (
    <Group gap={4} mt={4} wrap="nowrap" align="flex-start">
      <Icon size={16} stroke={1.75} color={colour} aria-hidden style={{ flex: 'none' }} />
      <Text size="xs" fw={600} c={colour}>
        {nepaliDigits ? toNepaliDigits(text) : text}
      </Text>
    </Group>
  );
}

/** The trend as one quiet line in ink on the gold: shape only, the chart below has the figures. */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const top = Math.max(1, ...values);
  const bottom = Math.min(0, ...values);
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * 100;
      const y = 100 - ((v - bottom) / (top - bottom)) * 100;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
  return (
    <svg className={classes.spark} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
