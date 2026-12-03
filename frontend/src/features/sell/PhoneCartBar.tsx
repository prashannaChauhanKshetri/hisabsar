import { Button, Group } from '@mantine/core';
import { IconChevronUp } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { formatNpr } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import classes from './sell.module.css';

interface PhoneCartBarProps {
  count: number;
  totalNpr: number | null;
  /** Restarts the pulse when an item is added. */
  pulseAt: number | null;
  onOpen: () => void;
}

/**
 * On a phone the cart is not on screen; this bar stays at the bottom instead (plan §3a):
 * "3 items · NPR 4,450 · Pay". Tapping it opens the cart.
 */
export function PhoneCartBar({ count, totalNpr, pulseAt, onOpen }: PhoneCartBarProps) {
  const { t } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  return (
    <div className={classes.phoneBar}>
      <Button
        className={classes.phoneBarButton}
        size="lg"
        onClick={onOpen}
        justify="space-between"
        rightSection={<IconChevronUp size={20} stroke={1.75} />}
        fullWidth
      >
        <span key={pulseAt ?? 0} className={pulseAt ? classes.pulse : undefined}>
          <Group gap="xs" wrap="nowrap" className="hs-num">
            <span>{t('sell.items', { count })}</span>
            {totalNpr !== null && <span>· {formatNpr(totalNpr, { nepaliDigits })}</span>}
            <span>· {t('sell.pay')}</span>
          </Group>
        </span>
      </Button>
    </div>
  );
}
