import { Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { MoneyText } from '@/components/ui/MoneyText';

import classes from './customers.module.css';

interface OwedProps {
  npr: number;
  /** The part older than the shop's limit (Q13): said in red, under what is owed. */
  overdueNpr?: number;
  large?: boolean;
}

/** What a customer owes, said in words: "Owes", "Paid ahead" or "Settled", and what is overdue. */
export function Owed({ npr, overdueNpr = 0, large = false }: OwedProps) {
  const { t } = useTranslation();
  const label =
    npr > 0 ? t('customers.owes') : npr < 0 ? t('customers.paidAhead') : t('customers.settled');
  return (
    <span className={classes.owed}>
      <Text span size="xs" c={hs('text2')}>
        {label}
      </Text>
      {npr !== 0 && (
        <MoneyText
          value={Math.abs(npr)}
          fw={700}
          className={large ? classes.figure : undefined}
          c={hs('text')}
        />
      )}
      {overdueNpr > 0 && (
        <Text span size="xs" fw={600} c={hs('dangerText')}>
          {t('customers.overdue')} <MoneyText value={overdueNpr} inherit />
        </Text>
      )}
    </span>
  );
}
