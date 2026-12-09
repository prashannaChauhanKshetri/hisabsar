import { Text, Tooltip } from '@mantine/core';

import { formatNpr, formatRupees } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';
import { niceCeiling } from '@/lib/scale';

import classes from './bar-chart.module.css';

export interface Bar {
  key: string;
  /** Under the column, short: `15`, `Mangsir`. */
  axis: string;
  valueNpr: number;
  /** In the tooltip, under the amount: `2083 Mangsir 15 · 3 bills`. */
  detail: string;
}

/**
 * Money as columns, one series (so no legend: the card's title names it); below zero in red. Hover
 * or tap a column for its figures. The chart is one image to a screen reader, described by
 * `summary`; the figures themselves must also be on the page as text (a table).
 */
export function BarChart({
  bars,
  summary,
  labelEvery,
}: {
  bars: Bar[];
  summary: string;
  /** Label every n-th column (counted back from the last); by default all up to 12, else every 5th. */
  labelEvery?: number | undefined;
}) {
  const { nepaliDigits } = usePreferences();
  const values = bars.map((b) => b.valueNpr);
  const top = niceCeiling(Math.max(0, ...values));
  const bottom = -niceCeiling(-Math.min(0, ...values));
  const range = top - bottom;
  const zero = range > 0 ? (-bottom / range) * 100 : 0;
  const ticks = [top, top / 2, 0, ...(bottom < 0 ? [bottom] : [])];
  // Counted back from the last column, so the latest is always labelled.
  const every = labelEvery ?? (bars.length <= 12 ? 1 : 5);
  const at = (value: number) => `${String(range > 0 ? ((value - bottom) / range) * 100 : 0)}%`;

  return (
    <div className={classes.chart} role="img" aria-label={summary}>
      <div className={classes.ticks} aria-hidden>
        {ticks.map((tick) => (
          <span key={tick} className="hs-num" style={{ bottom: at(tick) }}>
            {formatRupees(tick, { nepaliDigits })}
          </span>
        ))}
      </div>
      <div className={classes.plot}>
        {ticks.map((tick) => (
          <div
            key={tick}
            className={tick === 0 ? classes.baseline : classes.gridline}
            style={{ bottom: at(tick) }}
          />
        ))}
        {bars.map((b) => {
          const height = `${String(range > 0 ? (Math.abs(b.valueNpr) / range) * 100 : 0)}%`;
          return (
            <Tooltip
              key={b.key}
              events={{ hover: true, focus: false, touch: true }}
              label={
                <div className={classes.tip}>
                  <Text size="sm" fw={700} className="hs-num" inherit>
                    {formatNpr(b.valueNpr, { nepaliDigits })}
                  </Text>
                  <Text size="xs" inherit>
                    {b.detail}
                  </Text>
                </div>
              }
            >
              <div className={classes.slot}>
                {b.valueNpr !== 0 && (
                  <div
                    className={b.valueNpr > 0 ? classes.bar : classes.barBelow}
                    style={
                      b.valueNpr > 0
                        ? { bottom: `${String(zero)}%`, height }
                        : { top: `${String(100 - zero)}%`, height }
                    }
                  />
                )}
              </div>
            </Tooltip>
          );
        })}
      </div>
      <div />
      <div className={classes.axis} aria-hidden>
        {bars.map((b, i) => (
          <span key={b.key} className="hs-num">
            {(bars.length - 1 - i) % every === 0 ? b.axis : ''}
          </span>
        ))}
      </div>
    </div>
  );
}
