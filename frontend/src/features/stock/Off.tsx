import { Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';

/** A count's difference: "+2", "−1" (the sign says it, the colour helps), or "Matches". */
export function Off({ off }: { off: number }) {
  const { t } = useTranslation();
  if (off === 0) {
    return (
      <Text span size="sm" c={hs('text2')}>
        {t('stock.matches')}
      </Text>
    );
  }
  return (
    <Text
      span
      size="sm"
      fw={600}
      className="hs-num"
      c={off > 0 ? hs('successText') : hs('warningText')}
    >
      {off > 0 ? `+${String(off)}` : `−${String(-off)}`}
    </Text>
  );
}
