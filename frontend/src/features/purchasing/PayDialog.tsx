import { Button, Group, Modal, SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useSuppliersPay } from '@/api/hisabsar';
import { type Supplier, SupplierPaymentMethod } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { DayInput } from '@/components/ui/DayInput';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { MoneyText } from '@/components/ui/MoneyText';
import { isoDay, nepalDateOf } from '@/lib/calendar';

import { purchasingChanged } from './api';

const METHODS = Object.values(SupplierPaymentMethod);

/** Pay a supplier what is owed, in part or in full. Never from the counter's drawer (Q9). */
export function PayDialog({ supplier, onClose }: { supplier: Supplier; onClose: () => void }) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const queryClient = useQueryClient();
  const pay = useSuppliersPay();
  // Made once per dialog: pressing Pay twice, or a retry after a lost answer, pays once.
  const [clientUuid] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState<number | null>(supplier.balanceNpr);
  const [method, setMethod] = useState<SupplierPaymentMethod>('CASH');
  const [paidOn, setPaidOn] = useState(() => isoDay(nepalDateOf(new Date())));
  const [note, setNote] = useState('');
  const tooMuch = (amount ?? 0) > supplier.balanceNpr;
  const left = supplier.balanceNpr - (amount ?? 0);

  const submit = () => {
    if (!amount || tooMuch) return;
    pay.mutate(
      {
        supplierId: supplier.id,
        data: { clientUuid, amountNpr: amount, method, paidOn, note: note.trim() },
      },
      {
        onSuccess: () => {
          purchasingChanged(queryClient);
          notifications.show({ message: t('suppliers.paidDone'), withCloseButton: false });
          onClose();
        },
      },
    );
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={t('suppliers.payTitle', { name: supplier.name })}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Stack gap="md">
          <MoneyInput
            data-autofocus
            required
            label={t('suppliers.amount')}
            description={
              <>
                {t('suppliers.youOwe')} <MoneyText value={supplier.balanceNpr} inherit />
              </>
            }
            error={tooMuch ? t('errors.more_than_owed') : null}
            value={amount}
            onChange={setAmount}
          />
          <Stack gap={4}>
            <Text fw={500} size={touch ? 'md' : 'sm'} id="pay-method">
              {t('purchases.paidBy')}
            </Text>
            <SegmentedControl
              aria-labelledby="pay-method"
              fullWidth
              data={METHODS.map((value) => ({ value, label: t(`purchases.methods.${value}`) }))}
              value={method}
              onChange={(value) => {
                setMethod(value);
              }}
            />
          </Stack>
          <DayInput label={t('suppliers.paidOn')} value={paidOn} onChange={setPaidOn} required />
          <TextInput
            label={t('suppliers.note')}
            placeholder={t('suppliers.notePlaceholder')}
            maxLength={200}
            value={note}
            onChange={(e) => {
              setNote(e.currentTarget.value);
            }}
          />
          <Text size="sm" c={hs('text2')}>
            {t('suppliers.notFromDrawer')}
          </Text>
          {amount != null && amount > 0 && !tooMuch && (
            <Text size="sm">
              {left === 0 ? (
                t('suppliers.willBeSettled')
              ) : (
                <>
                  {t('suppliers.stillOwed')} <MoneyText value={left} inherit fw={600} />
                </>
              )}
            </Text>
          )}
          {pay.error && <ErrorAlert>{t(`errors.${pay.error.code}`)}</ErrorAlert>}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('suppliers.cancel')}
            </Button>
            <Button type="submit" disabled={!amount || tooMuch} loading={pay.isPending}>
              {t('suppliers.payButton')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
