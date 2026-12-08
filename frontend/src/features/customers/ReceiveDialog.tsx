import { Button, Group, Modal, SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCustomersReceive } from '@/api/hisabsar';
import { type Customer, MoneyMethod } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { MoneyText } from '@/components/ui/MoneyText';

import { customersChanged } from './api';

const METHODS = Object.values(MoneyMethod);

interface ReceiveDialogProps {
  customer: Customer;
  /** This device's counter: cash goes into its drawer, QR into its QR check (Q8). */
  register: { id: string; code: string } | null;
  onClose: () => void;
}

/** A customer pays back what they owe, in part or in full; never more. */
export function ReceiveDialog({ customer, register, onClose }: ReceiveDialogProps) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const queryClient = useQueryClient();
  const receive = useCustomersReceive();
  // Made once per dialog: pressing Save twice, or a retry after a lost answer, receives once.
  const [clientUuid] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState<number | null>(customer.balanceNpr);
  const [method, setMethod] = useState<MoneyMethod>(register ? 'CASH' : 'QR');
  const [note, setNote] = useState('');
  const tooMuch = (amount ?? 0) > customer.balanceNpr;
  const left = customer.balanceNpr - (amount ?? 0);
  const needsCounter = method === 'CASH' && !register;
  const where = {
    CASH: t('customers.cashGoes', { counter: register?.code ?? '' }),
    QR: register ? t('customers.qrGoes', { counter: register.code }) : t('customers.qrNoCounter'),
    BANK: t('customers.bankGoes'),
  }[method];

  const submit = () => {
    if (!amount || tooMuch || needsCounter) return;
    receive.mutate(
      {
        customerId: customer.id,
        data: {
          clientUuid,
          amountNpr: amount,
          method,
          registerId: method === 'BANK' ? null : (register?.id ?? null),
          receivedAt: new Date().toISOString(),
          note: note.trim(),
        },
      },
      {
        onSuccess: () => {
          customersChanged(queryClient);
          notifications.show({ message: t('customers.receivedDone'), withCloseButton: false });
          onClose();
        },
      },
    );
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={t('customers.receiveTitle', { name: customer.name })}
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
            label={t('customers.amount')}
            description={
              <>
                {t('customers.owes')} <MoneyText value={customer.balanceNpr} inherit />
              </>
            }
            error={tooMuch ? t('errors.more_than_owed') : null}
            value={amount}
            onChange={setAmount}
          />
          <Stack gap={4}>
            <Text fw={500} size={touch ? 'md' : 'sm'} id="receive-method">
              {t('customers.paidWith')}
            </Text>
            <SegmentedControl
              aria-labelledby="receive-method"
              fullWidth
              data={METHODS.map((value) => ({ value, label: t(`customers.methods.${value}`) }))}
              value={method}
              onChange={(value) => {
                setMethod(value);
              }}
            />
            <Text size="sm" c={needsCounter ? hs('dangerText') : hs('text2')}>
              {needsCounter ? t('errors.counter_needed') : where}
            </Text>
          </Stack>
          <TextInput
            label={t('customers.note')}
            placeholder={t('customers.paymentNotePlaceholder')}
            maxLength={200}
            value={note}
            onChange={(e) => {
              setNote(e.currentTarget.value);
            }}
          />
          {amount != null && amount > 0 && !tooMuch && (
            <Text size="sm">
              {left === 0 ? (
                t('customers.willBeSettled')
              ) : (
                <>
                  {t('customers.stillOwed')} <MoneyText value={left} inherit fw={600} />
                </>
              )}
            </Text>
          )}
          {receive.error && <ErrorAlert>{t(`errors.${receive.error.code}`)}</ErrorAlert>}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('customers.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={!amount || tooMuch || needsCounter}
              loading={receive.isPending}
            >
              {t('customers.receiveButton')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
