import { Checkbox, SegmentedControl, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import type { RefundMethodEnum } from '@/api/model';
import { hs } from '@/app/tokens';
import { formatNpr } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

/** `paid`: each part goes back the way it came. Only a split bill needs that choice. */
export type RefundChoice = 'paid' | RefundMethodEnum;

interface RefundFieldsProps {
  choices: RefundChoice[];
  value: RefundChoice;
  onChange: (value: RefundChoice) => void;
  /** What goes back in cash, and by QR. */
  cashNpr: number;
  qrNpr: number;
  qrSent: boolean;
  onQrSent: (sent: boolean) => void;
  disabled: boolean;
}

/** How the money goes back (R2): in cash, or sent from the owner's own payment app. */
export function RefundFields(props: RefundFieldsProps) {
  const { t } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const npr = (amount: number) => formatNpr(amount, { nepaliDigits });
  return (
    <div>
      <Text size="sm" fw={500} mb={4} id="refund-label">
        {t('bills.refund')}
      </Text>
      <SegmentedControl
        fullWidth
        disabled={props.disabled}
        aria-labelledby="refund-label"
        data={props.choices.map((value) => ({
          value,
          label: value === 'paid' ? t('bills.refundAsPaid') : t(`bills.${value}`),
        }))}
        value={props.value}
        onChange={(value) => {
          props.onChange(value);
          props.onQrSent(false);
        }}
      />
      {props.cashNpr > 0 && (
        <Text mt="sm" c={hs('text')}>
          {t('bills.giveCash', { amount: npr(props.cashNpr) })}
        </Text>
      )}
      {props.qrNpr > 0 && (
        <Checkbox
          mt="sm"
          size="lg"
          iconColor={hs('onPrimary')}
          label={t('bills.qrSent', { amount: npr(props.qrNpr) })}
          description={t('bills.qrSentHelp')}
          disabled={props.disabled}
          checked={props.qrSent}
          onChange={(e) => {
            props.onQrSent(e.currentTarget.checked);
          }}
        />
      )}
    </div>
  );
}
