import { Button, Group, Modal, Stack, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useVariantsUpdate } from '@/api/hisabsar';
import type { Variant } from '@/api/model';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyInput } from '@/components/ui/MoneyInput';

import { variantSaved } from './api';

export type MoneyField = 'price' | 'cost';

interface VariantMoneyDialogProps {
  productId: string;
  variant: Variant;
  /** "Maroon M", for the title. */
  label: string;
  field: MoneyField;
  onClose: () => void;
}

/**
 * Change one variant's selling price (with a reason, kept in the price history) or its cost.
 * Opened only for a chosen variant, so its fields start from that variant's current amount.
 */
export function VariantMoneyDialog({
  productId,
  variant,
  label,
  field,
  onClose,
}: VariantMoneyDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const update = useVariantsUpdate();
  const current = field === 'price' ? variant.priceNpr : (variant.costNpr ?? null);
  const [amount, setAmount] = useState<number | null>(current);
  const [reason, setReason] = useState('');

  const save = () => {
    if (amount == null) return;
    update.mutate(
      {
        variantId: variant.id,
        data:
          field === 'price'
            ? { priceNpr: amount, priceReason: reason.trim() }
            : { costNpr: amount },
      },
      {
        onSuccess: (saved) => {
          variantSaved(queryClient, productId, saved);
          notifications.show({
            message: t(field === 'price' ? 'products.priceChanged' : 'products.costChanged'),
            withCloseButton: false,
          });
          onClose();
        },
      },
    );
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={t(field === 'price' ? 'products.changePrice' : 'products.changeCost', {
        variant: label,
      })}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Stack gap="md">
          <MoneyInput
            data-autofocus
            label={t(field === 'price' ? 'products.newPrice' : 'products.newCost')}
            value={amount}
            onChange={setAmount}
          />
          {field === 'price' && (
            <TextInput
              label={t('products.reason')}
              description={t('products.reasonHelp')}
              maxLength={200}
              value={reason}
              onChange={(e) => {
                setReason(e.currentTarget.value);
              }}
            />
          )}
          {update.error && <ErrorAlert>{t(`errors.${update.error.code}`)}</ErrorAlert>}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('products.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={amount == null || amount === current}
              loading={update.isPending}
            >
              {t('products.saveChanges')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
