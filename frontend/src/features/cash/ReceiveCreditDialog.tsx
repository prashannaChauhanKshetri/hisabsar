import { Button, Group, Modal, SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCustomersDetail } from '@/api/hisabsar';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { CustomerPicker, type PickedCustomer } from '@/components/ui/CustomerPicker';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { MoneyText } from '@/components/ui/MoneyText';
import { owedHere } from '@/lib/offline/customers';
import { deviceDb } from '@/lib/offline/db';
import type { NewPayment } from '@/lib/offline/payments';
import { formatPhone } from '@/lib/phone';

interface ReceiveCreditDialogProps {
  registerId: string;
  /** May add a customer while choosing (customers.manage). */
  canAddCustomers: boolean;
  onSave: (payment: NewPayment) => void;
  onClose: () => void;
}

/**
 * A customer pays back credit at the counter (2D, Q8): cash goes into this drawer and shows at Day
 * close as Credit received; QR is added to the day's QR check. Works offline: the counter's own
 * figure of what they owe is the guide; the server has the last word.
 */
export function ReceiveCreditDialog(props: ReceiveCreditDialogProps) {
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  if (!customer) {
    return (
      <CustomerPicker
        registerId={props.registerId}
        canAdd={props.canAddCustomers}
        onChoose={setCustomer}
        onClose={props.onClose}
      />
    );
  }
  return (
    <Amount
      {...props}
      customer={customer}
      onChange={() => {
        setCustomer(null);
      }}
    />
  );
}

interface AmountProps extends ReceiveCreditDialogProps {
  customer: PickedCustomer;
  onChange: () => void;
}

function Amount({ customer, registerId, onSave, onClose, onChange }: AmountProps) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const phone = useMediaQuery('(max-width: 36em)');
  // Online, the server's figure: the device's copy can lag a sync by a few seconds. Offline, or for
  // a customer the server does not know yet, the device's own.
  const server = useCustomersDetail(customer.id, {
    query: { retry: false, staleTime: 0, gcTime: 0 },
  });
  const serverNpr = server.data?.balanceNpr;
  const owed = useLiveQuery(
    () => (server.isPending ? undefined : owedHere(deviceDb, customer.id, serverNpr)),
    [customer.id, server.isPending, serverNpr],
  );
  // Undefined until typed in: until then, what they owe.
  const [amount, setAmount] = useState<number | null | undefined>(undefined);
  const [method, setMethod] = useState<'CASH' | 'QR'>('CASH');
  const [note, setNote] = useState('');
  const shown = amount === undefined ? (owed !== undefined && owed > 0 ? owed : null) : amount;
  // Never more than this counter knows they owe (the server would refuse it, with the notes
  // already in the drawer).
  const tooMuch = owed !== undefined && shown !== null && shown > Math.max(owed, 0);
  const ready = shown !== null && shown > 0 && !tooMuch;

  return (
    <Modal
      opened
      onClose={onClose}
      fullScreen={phone}
      title={t('cash.receiveTitle')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          onSave({ customerId: customer.id, registerId, amountNpr: shown, method, note });
        }}
      >
        <Stack gap="md">
          <Group justify="space-between" wrap="nowrap" gap="sm">
            <div>
              <Text fw={600}>{customer.name}</Text>
              <Text size="sm" c={hs('text2')} className="hs-num">
                {formatPhone(customer.phone)}
              </Text>
            </div>
            <Button
              variant="subtle"
              color="teal"
              size={touch ? 'lg' : 'compact-sm'}
              onClick={onChange}
            >
              {t('cash.changeCustomer')}
            </Button>
          </Group>
          <MoneyInput
            data-autofocus
            required
            size={touch ? 'lg' : 'md'}
            label={t('cash.amountReceived')}
            description={
              owed !== undefined && owed > 0 ? (
                <>
                  {t('customers.owes')} <MoneyText value={owed} inherit />
                </>
              ) : (
                t('cash.owesNothing')
              )
            }
            error={tooMuch ? t('errors.more_than_owed') : null}
            value={shown}
            onChange={setAmount}
          />
          <SegmentedControl
            fullWidth
            aria-label={t('customers.paidWith')}
            data={[
              { value: 'CASH', label: t('customers.methods.CASH') },
              { value: 'QR', label: t('customers.methods.QR') },
            ]}
            value={method}
            onChange={(value) => {
              setMethod(value);
            }}
          />
          <Text size="sm" c={hs('text2')}>
            {method === 'CASH' ? t('cash.creditIntoDrawer') : t('cash.creditIntoQr')}
          </Text>
          <TextInput
            label={t('customers.note')}
            placeholder={t('customers.paymentNotePlaceholder')}
            maxLength={200}
            value={note}
            onChange={(e) => {
              setNote(e.currentTarget.value);
            }}
          />
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('customers.cancel')}
            </Button>
            <Button type="submit" disabled={!ready}>
              {t('customers.receiveButton')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
