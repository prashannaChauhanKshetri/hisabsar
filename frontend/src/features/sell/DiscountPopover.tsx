import { Button, Group, NumberInput, Popover, SegmentedControl, Stack, Text } from '@mantine/core';
import { type ReactElement, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { MoneyInput } from '@/components/ui/MoneyInput';
import type { Discount } from '@/lib/bill-maths';
import { formatNpr } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

interface DiscountPopoverProps {
  /** What the popover is for, e.g. "Discount on Kurtha A-12" or "Bill discount". */
  label: string;
  value: Discount | null;
  /** The amount the discount is taken from: a rupee discount can't be more. */
  base: number;
  onChange: (discount: Discount | null) => void;
  /** The button that opens it, given the function that toggles the popover. */
  target: (toggle: () => void) => ReactElement;
}

/** A discount in rupees or percent, for one line or the whole bill. Enter applies. */
export function DiscountPopover({ label, value, base, onChange, target }: DiscountPopoverProps) {
  const [opened, setOpened] = useState(false);
  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      trapFocus
      withArrow
      position="bottom-end"
      shadow="md"
    >
      <Popover.Target>
        {target(() => {
          setOpened((o) => !o);
        })}
      </Popover.Target>
      <Popover.Dropdown>
        {opened && (
          <DiscountForm
            label={label}
            value={value}
            base={base}
            onDone={(discount) => {
              if (discount !== undefined) onChange(discount);
              setOpened(false);
            }}
          />
        )}
      </Popover.Dropdown>
    </Popover>
  );
}

function DiscountForm({
  label,
  value,
  base,
  onDone,
}: {
  label: string;
  value: Discount | null;
  base: number;
  /** `undefined`: closed without a change. */
  onDone: (discount: Discount | null | undefined) => void;
}) {
  const { t } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const [type, setType] = useState<Discount['type']>(value?.type ?? 'npr');
  const [amount, setAmount] = useState<number | null>(value?.value ?? null);

  const tooBig = amount !== null && (type === 'percent' ? amount > 100 : amount > base);
  const error = tooBig
    ? type === 'percent'
      ? t('sell.percentTooBig')
      : t('sell.discountTooBig', { amount: formatNpr(base, { nepaliDigits }) })
    : null;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (tooBig) return;
        onDone(amount ? { type, value: amount } : null);
      }}
    >
      <Stack gap="sm" w="16rem">
        <Text fw={600} size="sm">
          {label}
        </Text>
        <SegmentedControl
          fullWidth
          aria-label={t('sell.discountIn')}
          data={[
            { value: 'npr', label: t('sell.rupees') },
            { value: 'percent', label: t('sell.percent') },
          ]}
          value={type}
          onChange={(next) => {
            setType(next);
          }}
        />
        {type === 'npr' ? (
          <MoneyInput
            data-autofocus
            label={t('sell.discountAmount')}
            value={amount}
            onChange={setAmount}
            error={error}
          />
        ) : (
          <NumberInput
            data-autofocus
            label={t('sell.discountAmount')}
            suffix=" %"
            allowDecimal={false}
            allowNegative={false}
            hideControls
            value={amount ?? ''}
            onChange={(v) => {
              setAmount(typeof v === 'number' ? v : null);
            }}
            error={error}
          />
        )}
        <Group justify="space-between">
          {value ? (
            <Button
              variant="subtle"
              color="maroon"
              onClick={() => {
                onDone(null);
              }}
            >
              {t('sell.removeDiscount')}
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" disabled={tooBig}>
            {t('sell.apply')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
