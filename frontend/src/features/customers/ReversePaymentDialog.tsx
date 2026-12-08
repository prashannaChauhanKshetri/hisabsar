import { Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCustomersPaymentReverse } from '@/api/hisabsar';
import type { CustomerLedgerEntry } from '@/api/model';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';

import { customersChanged } from './api';

interface ReversePaymentDialogProps {
  customerId: string;
  entry: CustomerLedgerEntry;
  onClose: () => void;
}

/** A payment entered wrongly: kept on the statement, marked reversed, and owed again. Cash also
 * leaves the drawer's expected cash while its day is open; a closed day never changes. */
export function ReversePaymentDialog({ customerId, entry, onClose }: ReversePaymentDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const reverse = useCustomersPaymentReverse();
  const [reason, setReason] = useState('');

  const submit = () => {
    if (!entry.paymentId || !reason.trim()) return;
    reverse.mutate(
      { customerId, paymentId: entry.paymentId, data: { reason: reason.trim() } },
      {
        onSuccess: () => {
          customersChanged(queryClient);
          notifications.show({ message: t('customers.reversedDone'), withCloseButton: false });
          onClose();
        },
      },
    );
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={t('customers.reverseTitle')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Stack gap="md">
          <Text size="sm">
            {t('customers.reverseHelp')}{' '}
            <MoneyText value={Math.abs(entry.amountNpr)} inherit fw={600} />
          </Text>
          {entry.method === 'CASH' && <Text size="sm">{t('customers.reverseCash')}</Text>}
          <TextInput
            data-autofocus
            required
            label={t('customers.reverseReason')}
            maxLength={200}
            value={reason}
            onChange={(e) => {
              setReason(e.currentTarget.value);
            }}
          />
          {reverse.error && <ErrorAlert>{t(`errors.${reverse.error.code}`)}</ErrorAlert>}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('customers.keep')}
            </Button>
            <Button
              type="submit"
              color="maroon.6"
              disabled={!reason.trim()}
              loading={reverse.isPending}
            >
              {t('customers.reverse')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
