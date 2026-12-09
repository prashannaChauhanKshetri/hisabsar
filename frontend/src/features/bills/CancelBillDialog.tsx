import { Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  getCustomersDetailQueryKey,
  getSalesListQueryKey,
  getSalesRetrieveQueryKey,
  useSalesCancel,
} from '@/api/hisabsar';
import type { RefundMethodEnum, SaleDetail } from '@/api/model';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';

import { billSeq, typedBillNo } from './confirm';
import { type RefundChoice, RefundFields } from './RefundFields';

/** Cancel a whole bill: why, and how the money goes back (plan 1D.2). */
export function CancelBillDialog({ sale, onClose }: { sale: SaleDetail; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const cancel = useSalesCancel();
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  // What was left on credit comes off what the customer owes (2D); only what was paid goes back.
  const credit = sale.payments
    .filter((p) => p.method === 'CREDIT')
    .reduce((sum, p) => sum + p.amountNpr, 0);
  const paid = sale.payments.filter((p) => p.method !== 'CREDIT');
  // Paid partly with returned items (an exchange): it all goes back as money (R5).
  const asPaid = paid.length > 1 && !paid.some((p) => p.method === 'EXCHANGE');
  const [refund, setRefund] = useState<RefundChoice>(
    asPaid ? 'paid' : paid[0]?.method === 'QR_STATIC' ? 'QR_STATIC' : 'CASH',
  );
  const [qrSent, setQrSent] = useState(false);

  const back = (method: RefundMethodEnum) =>
    refund === 'paid'
      ? (sale.payments.find((p) => p.method === method)?.amountNpr ?? 0)
      : refund === method
        ? sale.totalNpr - credit
        : 0;
  const cash = back('CASH');
  const qr = back('QR_STATIC');
  const choices: RefundChoice[] = ['CASH', 'QR_STATIC'];
  if (asPaid) choices.unshift('paid');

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
          if (sale.customerId) {
            void queryClient.invalidateQueries({
              queryKey: getCustomersDetailQueryKey(sale.customerId),
            });
          }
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
          <TextInput
            required
            label={t('bills.cancelType')}
            description={t('bills.cancelTypeHelp', { seq: billSeq(sale.billNo) })}
            autoComplete="off"
            // People type the last part, digits: the number pad on a phone.
            inputMode="numeric"
            maxLength={40}
            value={typed}
            onChange={(e) => {
              setTyped(e.currentTarget.value);
            }}
          />
          {credit > 0 && (
            <Text size="sm" fw={600}>
              {t('bills.offWhatIsOwed', { name: sale.customerName })}{' '}
              <MoneyText value={credit} inherit />
            </Text>
          )}
          {sale.totalNpr - credit > 0 && (
            <RefundFields
              choices={choices}
              disabled={cancel.isPending}
              value={refund}
              onChange={setRefund}
              cashNpr={cash}
              qrNpr={qr}
              qrSent={qrSent}
              onQrSent={setQrSent}
            />
          )}
          {cancel.error && <ErrorAlert>{t(`errors.${cancel.error.code}`)}</ErrorAlert>}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('bills.keep')}
            </Button>
            <Button
              type="submit"
              color="maroon.6"
              disabled={!reason.trim() || !typedBillNo(typed, sale.billNo) || (qr > 0 && !qrSent)}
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
