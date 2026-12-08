import { Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useSuppliersPaymentReverse } from '@/api/hisabsar';
import type { LedgerEntry } from '@/api/model';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';

import { purchasingChanged } from './api';

interface ReversePaymentDialogProps {
  supplierId: string;
  entry: LedgerEntry;
  onClose: () => void;
}

/** A payment entered wrongly: kept on the statement, marked reversed, and owed again. */
export function ReversePaymentDialog({ supplierId, entry, onClose }: ReversePaymentDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const reverse = useSuppliersPaymentReverse();
  const [reason, setReason] = useState('');

  const submit = () => {
    if (!entry.paymentId || !reason.trim()) return;
    reverse.mutate(
      { supplierId, paymentId: entry.paymentId, data: { reason: reason.trim() } },
      {
        onSuccess: () => {
          purchasingChanged(queryClient);
          notifications.show({ message: t('suppliers.reversedDone'), withCloseButton: false });
          onClose();
        },
      },
    );
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={t('suppliers.reverseTitle')}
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
            {t('suppliers.reverseHelp')}{' '}
            <MoneyText value={Math.abs(entry.amountNpr)} inherit fw={600} />
          </Text>
          <TextInput
            data-autofocus
            required
            label={t('suppliers.reverseReason')}
            maxLength={200}
            value={reason}
            onChange={(e) => {
              setReason(e.currentTarget.value);
            }}
          />
          {reverse.error && <ErrorAlert>{t(`errors.${reverse.error.code}`)}</ErrorAlert>}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('suppliers.keep')}
            </Button>
            <Button
              type="submit"
              color="maroon.6"
              disabled={!reason.trim()}
              loading={reverse.isPending}
            >
              {t('suppliers.reverse')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
