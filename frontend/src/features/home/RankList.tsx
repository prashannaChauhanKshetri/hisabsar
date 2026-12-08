import { Text } from '@mantine/core';
import type { ReactNode } from 'react';

import { hs } from '@/app/tokens';

import classes from './home.module.css';

export interface RankItem {
  key: string;
  name: ReactNode;
  detail?: ReactNode;
  /** The figure on the right, e.g. "12 sold". */
  figure: ReactNode;
  /** What the bar is drawn from; the longest bar is the largest value. */
  value: number;
}

/**
 * A ranked list with a thin bar under each row for its size against the first. The figure is
 * always written out: the bar only helps the eye compare.
 */
export function RankList({ items, label }: { items: RankItem[]; label: string }) {
  const top = Math.max(1, ...items.map((i) => i.value));
  return (
    <ol className={classes.list} aria-label={label}>
      {items.map((item) => (
        <li key={item.key} className={classes.rank}>
          <div className={classes.name}>
            <Text size="sm" fw={600} c={hs('text')} lineClamp={2}>
              {item.name}
            </Text>
            {item.detail && (
              <Text size="xs" c={hs('text2')}>
                {item.detail}
              </Text>
            )}
          </div>
          <Text size="sm" fw={600} c={hs('text')} className="hs-num" ta="right">
            {item.figure}
          </Text>
          <div className={classes.track} aria-hidden>
            <div
              className={classes.fill}
              style={{ width: `${String(Math.max(0, (item.value / top) * 100))}%` }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}
