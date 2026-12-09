import { ActionIcon, Button, Kbd, Text, UnstyledButton } from '@mantine/core';
import { IconUser, IconUserPlus, IconX } from '@tabler/icons-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { MoneyText } from '@/components/ui/MoneyText';
import { owedHere } from '@/lib/offline/customers';
import { deviceDb } from '@/lib/offline/db';
import { formatPhone } from '@/lib/phone';

import type { CartCustomer } from './cart-store';
import classes from './sell.module.css';

interface CustomerChipProps {
  customer: CartCustomer | null;
  touch: boolean;
  onPick: () => void;
  onRemove: () => void;
}

/** Who the bill is for, and what they owe as this counter knows it. Optional unless on credit. */
export function CustomerChip({ customer, touch, onPick, onRemove }: CustomerChipProps) {
  const { t } = useTranslation();
  const owed = useLiveQuery(
    () => (customer ? owedHere(deviceDb, customer.id) : Promise.resolve(0)),
    [customer?.id],
  );

  if (!customer) {
    return (
      <div className={classes.customerRow}>
        <Button
          variant="subtle"
          color="teal"
          size={touch ? 'lg' : 'compact-md'}
          leftSection={<IconUserPlus size={18} stroke={1.75} />}
          rightSection={touch ? null : <Kbd size="xs">F6</Kbd>}
          onClick={onPick}
        >
          {t('sell.customer')}
        </Button>
      </div>
    );
  }

  return (
    <div className={classes.customerRow}>
      <UnstyledButton
        className={classes.customerPick}
        onClick={onPick}
        aria-label={t('sell.changeCustomer', { name: customer.name })}
      >
        <IconUser size={20} stroke={1.75} aria-hidden />
        <span className={classes.customerName}>
          <Text span fw={600} truncate>
            {customer.name}
          </Text>
          <Text span size="xs" c={hs('text2')} className="hs-num">
            {formatPhone(customer.phone)}
          </Text>
        </span>
        {owed !== undefined && owed !== 0 && (
          <span className={classes.customerOwes}>
            <Text span size="xs" c={hs('text2')}>
              {owed > 0 ? t('sell.owes') : t('sell.paidAhead')}
            </Text>
            <MoneyText value={Math.abs(owed)} size="sm" fw={600} />
          </span>
        )}
      </UnstyledButton>
      <ActionIcon
        variant="subtle"
        color="teal"
        aria-label={t('sell.removeCustomer')}
        onClick={onRemove}
      >
        <IconX size={18} stroke={1.75} />
      </ActionIcon>
    </div>
  );
}
