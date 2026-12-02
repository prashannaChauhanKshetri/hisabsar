import { Text, type TextProps } from '@mantine/core';

import { formatNpr } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

interface MoneyTextProps extends TextProps {
  /** Whole rupees (ADR 0009). */
  value: number;
}

/** Shows an amount as `NPR 1,25,000`, in tabular figures so columns of amounts line up. */
export function MoneyText({ value, className, ...props }: MoneyTextProps) {
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  return (
    <Text span className={className ? `hs-num ${className}` : 'hs-num'} {...props}>
      {formatNpr(value, { nepaliDigits })}
    </Text>
  );
}
