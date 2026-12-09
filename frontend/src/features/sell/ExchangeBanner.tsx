import { Button, Group, Text } from '@mantine/core';
import { IconArrowsExchange } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import type { Exchange } from '@/lib/exchange';
import { localName } from '@/lib/local-name';
import { formatNpr } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import classes from './sell.module.css';
import { useDigits } from '@/lib/use-digits';

/** Above the cart while an exchange is on: what came back, and what it is worth. */
export function ExchangeBanner({
  exchange,
  touch,
  onCancel,
}: {
  exchange: Exchange;
  touch: boolean;
  onCancel: () => void;
}) {
  const digits = useDigits();
  const { t, i18n } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const items = exchange.items
    .map(
      (item) =>
        `${localName(item, i18n.language)} (${item.size}, ${item.colour}) × ${digits(item.qty)}`,
    )
    .join(', ');
  return (
    <section className={classes.exchange} aria-label={t('sell.exchange')}>
      {/* The button goes under the text when there is no room beside it (phones). */}
      <Group justify="space-between" align="flex-start" gap="xs">
        <Group gap="sm" wrap="nowrap" align="flex-start" className={classes.exchangeText}>
          <IconArrowsExchange
            size={20}
            stroke={1.75}
            aria-hidden
            className={classes.exchangeIcon}
          />
          <div>
            <Text size="sm" fw={600} className="hs-num">
              {t('sell.exchangeFrom', { number: exchange.billNo })}
            </Text>
            <Text size="sm" c={hs('text2')}>
              {t('sell.exchangeBack', {
                items,
                amount: formatNpr(exchange.creditNpr, { nepaliDigits }),
              })}
            </Text>
          </div>
        </Group>
        <Button
          variant="subtle"
          color="teal"
          size={touch ? 'lg' : 'compact-sm'}
          ml="auto"
          onClick={onCancel}
        >
          {t('sell.exchangeCancel')}
        </Button>
      </Group>
    </section>
  );
}
