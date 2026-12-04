import {
  Button,
  Checkbox,
  Group,
  Modal,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getSalesListQueryKey, getSalesRetrieveQueryKey, useSalesCancel } from '@/api/hisabsar';
import type { PaymentMethod, SaleDetail } from '@/api/model';
import { hs } from '@/app/tokens';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { formatNpr } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

/** `paid`: each part goes back the way it came. Only a split bill needs that choice. */
type RefundChoice = 'paid' | PaymentMethod;

/** Cancel a whole bill: why, and how the money goes back (plan 1D.2). */
export function CancelBillDialog({ sale, onClose }: { sale: SaleDetail; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const cancel = useSalesCancel();
  const [reason, setReason] = useState('');
  const [refund, setRefund] = useState<RefundChoice>(
    sale.payments.length > 1 ? 'paid' : (sale.payments[0]?.method ?? 'CASH'),
  );
  const [qrSent, setQrSent] = useState(false);

  const npr = (amount: number) => formatNpr(amount, { nepaliDigits });
  const back = (method: PaymentMethod) =>
    refund === 'paid'
      ? (sale.payments.find((p) => p.method === method)?.amountNpr ?? 0)
      : refund === method
        ? sale.totalNpr
        : 0;
  const cash = back('CASH');
  const qr = back('QR_STATIC');
  const choices: RefundChoice[] = ['CASH', 'QR_STATIC'];
  if (sale.payments.length > 1) choices.unshift('paid');

  const submit = () => {
    cancel.mutate(
      {
        saleId: sale.id,
        data: { reason: reason.trim(), refundMethod: refund === 'paid' ? null : refund },
      },
      {
        onSuccess: (saved) => {
          queryClient.setQueryData(getSalesRetrieveQueryKey(sale.id), saved);
          void queryClient.invalidateQueries({ queryKey: getSalesListQueryKey() });
          notifications.show({ message: t('bills.cancelDone'), withCloseButton: false });
          onClose();
        },
      },
    );
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={t('bills.cancelTitle', { number: sale.billNo })}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Stack gap="md">
          <Text size="sm">{t('bills.cancelHelp')}</Text>
          <TextInput
            data-autofocus
            required
            label={t('bills.cancelReason')}
            description={t('bills.cancelReasonHelp')}
            maxLength={200}
            value={reason}
            onChange={(e) => {
              setReason(e.currentTarget.value);
            }}
          />
          {sale.totalNpr > 0 && (
            <div>
              <Text size="sm" fw={500} mb={4} id="refund-label">
                {t('bills.refund')}
              </Text>
              <SegmentedControl
                fullWidth
                aria-labelledby="refund-label"
                data={choices.map((value) => ({
                  value,
                  label: value === 'paid' ? t('bills.refundAsPaid') : t(`bills.${value}`),
                }))}
                value={refund}
                onChange={(value) => {
                  setRefund(value);
                  setQrSent(false);
                }}
              />
              {cash > 0 && (
                <Text size="sm" mt="sm" c={hs('text')}>
                  {t('bills.giveCash', { amount: npr(cash) })}
                </Text>
              )}
              {qr > 0 && (
                <Checkbox
                  mt="sm"
                  size="lg"
                  iconColor={hs('onPrimary')}
                  label={t('bills.qrSent', { amount: npr(qr) })}
                  description={t('bills.qrSentHelp')}
                  checked={qrSent}
                  onChange={(e) => {
                    setQrSent(e.currentTarget.checked);
                  }}
                />
              )}
            </div>
          )}
          {cancel.error && <ErrorAlert>{t(`errors.${cancel.error.code}`)}</ErrorAlert>}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('bills.keep')}
            </Button>
            <Button
              type="submit"
              color="maroon.6"
              disabled={!reason.trim() || (qr > 0 && !qrSent)}
              loading={cancel.isPending}
            >
              {t('bills.cancel')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
