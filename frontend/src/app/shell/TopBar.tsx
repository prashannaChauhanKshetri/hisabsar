import { Group, Kbd, Text, UnstyledButton } from '@mantine/core';
import { useInterval } from '@mantine/hooks';
import { spotlight } from '@mantine/spotlight';
import { IconSearch } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { DateText } from '@/components/ui/DateText';
import { hs } from '@/app/tokens';

import { TOUCH_TARGET, useTouchMode } from '../touch-mode';
import { DisplayMenu } from './DisplayMenu';
import { LanguageToggle } from './LanguageToggle';
import classes from './TopBar.module.css';

/** Current time, refreshed every minute so the date rolls over at Nepal midnight. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useInterval(
    () => {
      setNow(new Date());
    },
    60_000,
    { autoInvoke: true },
  );
  return now;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);

interface TopBarProps {
  /** Shop name from the session; the register code is added once devices are paired (Phase 0b). */
  shopName: string;
  /** Extra controls on the left, e.g. the Sell screen's back button. */
  leading?: ReactNode;
  /** Status controls before the settings, e.g. the sync badge. */
  status?: ReactNode;
  /** Last item: the user menu. */
  account?: ReactNode;
}

export function TopBar({ shopName, leading, status, account }: TopBarProps) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const now = useNow();

  return (
    <Group h="100%" px="md" justify="space-between" wrap="nowrap" gap="sm">
      <Group gap="sm" wrap="nowrap" miw={0}>
        {leading}
        <Text fw={600} truncate>
          {shopName}
        </Text>
        <DateText value={now} size="sm" c={hs('text2')} visibleFrom="sm" />
      </Group>

      <Group gap="xs" wrap="nowrap">
        <UnstyledButton
          className={classes.search}
          mih={touch ? TOUCH_TARGET : 36}
          miw={touch ? TOUCH_TARGET : 36}
          onClick={spotlight.open}
          aria-label={t('search.open')}
        >
          <IconSearch size={16} stroke={1.75} aria-hidden />
          <Text size="sm" visibleFrom="md">
            {t('search.open')}
          </Text>
          {!touch && (
            <Kbd size="xs" visibleFrom="md">
              {isMac ? '⌘ K' : 'Ctrl K'}
            </Kbd>
          )}
        </UnstyledButton>
        {status}
        <LanguageToggle />
        <DisplayMenu />
        {account}
      </Group>
    </Group>
  );
}
