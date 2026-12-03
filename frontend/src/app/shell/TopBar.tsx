import { Group, Kbd, Text, UnstyledButton } from '@mantine/core';
import { useInterval } from '@mantine/hooks';
import { spotlight } from '@mantine/spotlight';
import { IconSearch } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { DateText } from '@/components/ui/DateText';
import { ShopAvatar } from '@/components/ui/ShopAvatar';
import { hs } from '@/app/tokens';

import { TOUCH_TARGET, useTouchMode } from '../touch-mode';
import { DisplayMenu } from './DisplayMenu';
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
  /** Shop name from the session. */
  shopName: string;
  /** The shop's logo; its initials show until one is uploaded (Settings → Shop). */
  logoUrl?: string | null;
  /** This device's counter (R1), once chosen in Settings → This device. */
  registerCode?: string | null;
  /** Extra controls on the left, e.g. the Sell screen's back button. */
  leading?: ReactNode;
  /** Status controls before the settings, e.g. the sync badge. */
  status?: ReactNode;
}

export function TopBar({
  shopName,
  logoUrl = null,
  registerCode = null,
  leading,
  status,
}: TopBarProps) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const now = useNow();

  return (
    <Group h="100%" px="md" justify="space-between" wrap="nowrap" gap="sm">
      <Group gap="sm" wrap="nowrap" miw={0}>
        {leading}
        <ShopAvatar name={shopName} src={logoUrl} size={28} />
        <Text fw={600} truncate>
          {shopName}
        </Text>
        {registerCode && (
          <Text size="sm" c={hs('text2')} className="hs-num" title={t('device.register')}>
            {registerCode}
          </Text>
        )}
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
          <IconSearch size={18} stroke={1.75} aria-hidden />
          <Text size="sm" visibleFrom="md">
            {t('search.open')}
          </Text>
          {!touch && (
            <Kbd size="xs" visibleFrom="md" className={classes.searchHint}>
              {isMac ? '⌘ K' : 'Ctrl K'}
            </Kbd>
          )}
        </UnstyledButton>
        {status}
        <DisplayMenu />
      </Group>
    </Group>
  );
}
