import { Stack, Text } from '@mantine/core';
import { IconMapOff } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { EmptyState } from '@/components/ui/EmptyState';
import { RouterButton } from '@/components/ui/RouterLinks';

import classes from './NotFound.module.css';

/** A wrong address: a cancelled bill for the missing page, then the way back. */
export function NotFound() {
  const { t } = useTranslation();
  return (
    <Stack align="center" gap={0} pt="xl">
      <div className={classes.slip} aria-hidden="true">
        <Text size="sm" fw={700} ta="center" c={hs('text')}>
          {t('notFound.slip')}
        </Text>
        <div className={classes.line}>
          <Text size="sm" c={hs('text')}>
            {t('notFound.slipItem')}
          </Text>
          <Text size="sm" c={hs('text2')} className="hs-num">
            {t('notFound.slipStock')}
          </Text>
        </div>
        <div className={classes.line}>
          <Text size="sm" fw={700} c={hs('text')}>
            {t('notFound.slipTotal')}
          </Text>
          <Text size="sm" fw={700} c={hs('text')} className="hs-num">
            NPR 0
          </Text>
        </div>
        <span className={classes.stamp}>{t('notFound.stamp')}</span>
      </div>
      <EmptyState
        icon={IconMapOff}
        title={t('notFound.title')}
        description={t('notFound.body')}
        action={<RouterButton to="/">{t('notFound.action')}</RouterButton>}
      />
    </Stack>
  );
}
