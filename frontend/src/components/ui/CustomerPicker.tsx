import { Button, Group, Modal, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { IconSearch, IconUserPlus } from '@tabler/icons-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { SyncCustomer } from '@/api/model';
import { hs } from '@/app/tokens';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';
import { addCustomer, findCustomers, PhoneError } from '@/lib/offline/customers';
import { deviceDb } from '@/lib/offline/db';
import { formatPhone, phoneDigits } from '@/lib/phone';

import classes from './customer-picker.module.css';

/** The customer chosen: enough to show and to name on a bill or a payment. */
export interface PickedCustomer {
  id: string;
  name: string;
  phone: string;
}

interface CustomerPickerProps {
  registerId: string;
  /** May add a customer here (customers.manage); otherwise only find one. */
  canAdd: boolean;
  onChoose: (customer: PickedCustomer) => void;
  onClose: () => void;
}

/**
 * Who a bill or a payment is for (2D): found on this device by name or phone, with or without the
 * network, or added on the spot with a name and a phone.
 */
export function CustomerPicker({ registerId, canAdd, onChoose, onClose }: CustomerPickerProps) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const [adding, setAdding] = useState(false);
  const matches = useLiveQuery(() => findCustomers(deviceDb, typed), [typed]) ?? [];
  const choose = (customer: SyncCustomer) => {
    onChoose({ id: customer.id, name: customer.name, phone: customer.phone });
  };
  // What was typed starts the new customer: digits as the phone, words as the name.
  const typedIsPhone = /^[\d\s+\-()]+$/.test(typed.trim());

  return (
    <Modal
      opened
      onClose={onClose}
      title={adding ? t('customerPicker.newCustomer') : t('customerPicker.title')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      {adding ? (
        <NewCustomer
          registerId={registerId}
          startName={typedIsPhone ? '' : typed.trim()}
          startPhone={typedIsPhone ? typed.trim() : ''}
          onSaved={choose}
          onBack={() => {
            setAdding(false);
          }}
        />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const first = matches[0];
            if (first) choose(first);
          }}
        >
          <Stack gap="sm">
            <TextInput
              data-autofocus
              type="search"
              leftSection={<IconSearch size={18} stroke={1.75} />}
              placeholder={t('customerPicker.search')}
              aria-label={t('customerPicker.search')}
              value={typed}
              onChange={(e) => {
                setTyped(e.currentTarget.value);
              }}
              autoComplete="off"
            />
            <ul className={classes.matches} aria-label={t('customerPicker.matches')}>
              {matches.map((customer, i) => (
                <li key={customer.id}>
                  <UnstyledButton
                    type="button"
                    className={classes.match}
                    data-first={i === 0 || undefined}
                    onClick={() => {
                      choose(customer);
                    }}
                  >
                    <span className={classes.customerName}>
                      <Text span fw={600} truncate>
                        {customer.name}
                      </Text>
                      <Text span size="sm" c={hs('text2')} className="hs-num">
                        {formatPhone(customer.phone)}
                      </Text>
                    </span>
                    {customer.balanceNpr > 0 && (
                      <span className={classes.customerOwes}>
                        <Text span size="xs" c={hs('text2')}>
                          {t('customerPicker.owes')}
                        </Text>
                        <MoneyText value={customer.balanceNpr} size="sm" fw={600} />
                      </span>
                    )}
                  </UnstyledButton>
                </li>
              ))}
            </ul>
            {typed.trim() && matches.length === 0 && (
              <Text size="sm" c={hs('text2')}>
                {t('customerPicker.noMatch')}
              </Text>
            )}
            {canAdd && (
              <Button
                variant="default"
                leftSection={<IconUserPlus size={18} stroke={1.75} />}
                onClick={() => {
                  setAdding(true);
                }}
              >
                {t('customerPicker.newCustomer')}
              </Button>
            )}
          </Stack>
        </form>
      )}
    </Modal>
  );
}

interface NewCustomerProps {
  registerId: string;
  startName: string;
  startPhone: string;
  onSaved: (customer: SyncCustomer) => void;
  onBack: () => void;
}

/** A name and a phone: all the counter needs. Saved on this device first. */
function NewCustomer({ registerId, startName, startPhone, onSaved, onBack }: NewCustomerProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(startName);
  const [phone, setPhone] = useState(startPhone);
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState(false);
  const nameError = tried && !name.trim() ? t('customers.nameRequired') : null;
  const phoneError = tried && !phoneDigits(phone) ? t('errors.phone_invalid') : null;

  const save = () => {
    setTried(true);
    setFailed(false);
    if (!name.trim() || !phoneDigits(phone)) return;
    addCustomer(deviceDb, { registerId, name, phone })
      .then(onSaved)
      .catch((error: unknown) => {
        if (!(error instanceof PhoneError)) setFailed(true);
      });
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Stack gap="md">
        <TextInput
          data-autofocus={startName ? undefined : true}
          required
          label={t('customers.name')}
          maxLength={120}
          autoComplete="off"
          value={name}
          error={nameError}
          onChange={(e) => {
            setName(e.currentTarget.value);
          }}
        />
        <TextInput
          data-autofocus={startName ? true : undefined}
          required
          type="tel"
          inputMode="tel"
          label={t('customers.phone')}
          description={t('customers.phoneHelp')}
          maxLength={20}
          className="hs-num"
          autoComplete="off"
          value={phone}
          error={phoneError}
          onChange={(e) => {
            setPhone(e.currentTarget.value);
          }}
        />
        {failed && <ErrorAlert>{t('customerPicker.saveFailed')}</ErrorAlert>}
        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={onBack}>
            {t('customerPicker.back')}
          </Button>
          <Button type="submit">{t('customerPicker.addAndChoose')}</Button>
        </Group>
      </Stack>
    </form>
  );
}
