import { NumberInput, type NumberInputProps } from '@mantine/core';

interface MoneyInputProps extends Omit<
  NumberInputProps,
  'value' | 'onChange' | 'decimalScale' | 'allowDecimal'
> {
  /** Whole rupees, or null while empty (ADR 0009: no paisa). */
  value: number | null;
  onChange: (npr: number | null) => void;
}

/**
 * Amount input in whole rupees: digits only, lakh grouping (1,25,000), never negative, never a
 * fraction. Typing "12.5" is not possible, so a float can never reach the API.
 */
export function MoneyInput({ value, onChange, ...props }: MoneyInputProps) {
  return (
    <NumberInput
      prefix="NPR "
      thousandSeparator=","
      thousandsGroupStyle="lakh"
      allowDecimal={false}
      allowNegative={false}
      min={0}
      max={10_000_000}
      clampBehavior="strict"
      hideControls
      className="hs-num"
      {...props}
      value={value ?? ''}
      onChange={(v) => {
        onChange(typeof v === 'number' ? v : null);
      }}
    />
  );
}
