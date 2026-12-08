import { Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { MoneyText } from '@/components/ui/MoneyText';

import classes from './purchasing.module.css';

/** What the shop owes a supplier, said in words: "You owe", "Owes you" or "Settled". */
export function Balance({ npr, large = false }: { npr: number; large?: boolean }) {
  const { t } = useTranslation();
  const label =
    npr > 0 ? t('suppliers.youOwe') : npr < 0 ? t('suppliers.owesYou') : t('suppliers.settled');
  return (
    <span className={classes.balance}>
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
    </span>
  );
}
