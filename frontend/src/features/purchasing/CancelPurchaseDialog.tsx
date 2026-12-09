import { Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconAlertTriangle } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getPurchasesDetailQueryKey, usePurchasesCancel } from '@/api/hisabsar';
import type { PurchaseDetail } from '@/api/model';
import { hs } from '@/app/tokens';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';
import { useShopItems } from '@/lib/shop-items';

import { purchasingChanged } from './api';

interface CancelPurchaseDialogProps {
  purchase: PurchaseDetail;
  onClose: () => void;
}

/** Cancel a purchase entered wrongly (Q7): why, and what it will do, before it is done. */
export function CancelPurchaseDialog({ purchase, onClose }: CancelPurchaseDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const cancel = usePurchasesCancel();
  const items = useShopItems();
  const [reason, setReason] = useState('');
  // Pieces already sold cannot come out again: the books go below zero, as a sale can make them.
  const onHand = new Map((items.data ?? []).map((i) => [i.variantId, i.onHand]));
  const goesBelow = purchase.lines.some((l) => (onHand.get(l.variantId) ?? l.qty) < l.qty);

  const submit = () => {
    if (!reason.trim()) return;
    cancel.mutate(
      { purchaseId: purchase.id, data: { reason: reason.trim() } },
      {
        onSuccess: (saved) => {
          queryClient.setQueryData(getPurchasesDetailQueryKey(purchase.id), saved);
          purchasingChanged(queryClient);
          notifications.show({ message: t('purchases.cancelDone'), withCloseButton: false });
          onClose();
        },
      },
    );
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={t('purchases.cancelTitle', { number: purchase.refNo })}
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
            {t('purchases.cancelHelp', {
              pieces: purchase.pieces,
              supplier: purchase.supplierName,
            })}{' '}
            <MoneyText value={purchase.totalNpr} inherit fw={600} />
          </Text>
          {goesBelow && (
            <Group gap="xs" wrap="nowrap" align="flex-start">
              <IconAlertTriangle size={18} stroke={1.75} color={hs('warningText')} aria-hidden />
              <Text size="sm">{t('purchases.cancelBelow')}</Text>
            </Group>
          )}
          <TextInput
            data-autofocus
            required
            label={t('purchases.cancelReason')}
            description={t('purchases.cancelReasonHelp')}
            maxLength={200}
            value={reason}
            onChange={(e) => {
              setReason(e.currentTarget.value);
            }}
          />
          {cancel.error && <ErrorAlert>{t(`errors.${cancel.error.code}`)}</ErrorAlert>}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('purchases.keep')}
            </Button>
            <Button
              type="submit"
              color="maroon.6"
              disabled={!reason.trim()}
              loading={cancel.isPending}
            >
              {t('purchases.cancel')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
