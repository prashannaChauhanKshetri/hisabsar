import { Group, Text } from '@mantine/core';
import { IconCash } from '@tabler/icons-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { RouterButton } from '@/components/ui/RouterLinks';
import { useCashDayCache } from '@/lib/cash-day';
import { deviceDb } from '@/lib/offline/db';

import classes from './sell.module.css';

/**
 * "The day is not open" (C1): a reminder, never a lock. Shown only once the server has said so, and
 * not while an opening made on this device is waiting to be sent.
 */
export function DayReminder({ registerId, touch }: { registerId: string; touch: boolean }) {
  const { t } = useTranslation();
  const known = useCashDayCache((s) => s.known[registerId]);
  const opening = useLiveQuery(
    () =>
      deviceDb.cashOutbox
        .where('registerId')
        .equals(registerId)
        .and((s) => s.status === 'pending' && s.step.kind === 'OPEN')
        .count(),
    [registerId],
  );
  if (known?.day !== null || opening !== 0) return null;
  return (
    <section className={classes.exchange} aria-label={t('sell.dayClosed')}>
      <Group justify="space-between" align="center" gap="xs">
        <Group gap="sm" wrap="nowrap" className={classes.exchangeText}>
          <IconCash size={20} stroke={1.75} aria-hidden className={classes.exchangeIcon} />
          <Text size="sm" c={hs('text')}>
            {t('sell.dayClosed')}
          </Text>
        </Group>
        <RouterButton
          to="/cash"
          variant="subtle"
          color="teal"
          size={touch ? 'lg' : 'compact-sm'}
          ml="auto"
        >
          {t('sell.openDay')}
        </RouterButton>
      </Group>
    </section>
  );
}
