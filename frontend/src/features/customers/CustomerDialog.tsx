import { Button, Group, Modal, SimpleGrid, Stack, Switch, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { useCustomersCreate, useCustomersUpdate } from '@/api/hisabsar';
import type { Customer, PatchedCustomerInRequest } from '@/api/model';
import { useTouchMode } from '@/app/touch-mode';
import { ErrorAlert } from '@/components/ui/ErrorAlert';

import { customersChanged } from './api';
import { phoneDigits } from '@/lib/phone';

const FIELD_ERRORS: readonly string[] = ['phone_invalid', 'phone_taken'];

interface CustomerDialogProps {
  /** Null: a new customer. */
  customer: Customer | null;
  onClose: () => void;
  onSaved?: (customer: Customer) => void;
}

/** Add a customer (name and phone), or change one's details. */
export function CustomerDialog({ customer, onClose, onSaved }: CustomerDialogProps) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const queryClient = useQueryClient();
  const create = useCustomersCreate();
  const update = useCustomersUpdate();
  const saving = create.isPending || update.isPending;
  const error = create.error ?? update.error;

  const form = useForm({
    initialValues: {
      name: customer?.name ?? '',
      phone: customer?.phone ?? '',
      address: customer?.address ?? '',
      note: customer?.note ?? '',
      isActive: customer?.isActive ?? true,
    },
    validate: {
      name: (v) => (v.trim() ? null : t('customers.nameRequired')),
      phone: (v) => (phoneDigits(v) ? null : t('errors.phone_invalid')),
    },
  });

  const done = (saved: Customer) => {
    customersChanged(queryClient);
    notifications.show({ message: t('customers.saved'), withCloseButton: false });
    onSaved?.(saved);
    onClose();
  };
  const onError = (code: string) => {
    if (code === 'phone_invalid' || code === 'phone_taken') {
      form.setFieldError('phone', t(`errors.${code}`));
    }
  };

  const submit = form.onSubmit((v) => {
    const values = {
      name: v.name.trim(),
      phone: v.phone.trim(),
      address: v.address.trim(),
      note: v.note.trim(),
    };
    const callbacks = {
      onSuccess: done,
      onError: (e: { code: string }) => {
        onError(e.code);
      },
    };
    if (!customer) {
      create.mutate({ data: values }, callbacks);
      return;
    }
    const data: PatchedCustomerInRequest = {};
    for (const key of ['name', 'phone', 'address', 'note'] as const) {
      if (form.isDirty(key)) data[key] = values[key];
    }
    if (form.isDirty('isActive')) data.isActive = v.isActive;
    update.mutate({ customerId: customer.id, data }, callbacks);
  });

  return (
    <Modal
      opened
      onClose={onClose}
      title={customer ? t('customers.editTitle', { name: customer.name }) : t('customers.addTitle')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
      size="lg"
    >
      <form onSubmit={submit} noValidate>
        <Stack gap="md">
          <SimpleGrid minColWidth="12rem" autoFlow="auto-fit">
            <TextInput
              data-autofocus
              required
              label={t('customers.name')}
              maxLength={120}
              autoComplete="off"
              {...form.getInputProps('name')}
            />
            <TextInput
              required
              type="tel"
              inputMode="tel"
              label={t('customers.phone')}
              description={t('customers.phoneHelp')}
              maxLength={20}
              className="hs-num"
              autoComplete="off"
              {...form.getInputProps('phone')}
            />
          </SimpleGrid>
          <TextInput
            label={t('customers.address')}
            maxLength={250}
            {...form.getInputProps('address')}
          />
          <TextInput
            label={t('customers.note')}
            placeholder={t('customers.notePlaceholder')}
            maxLength={250}
            {...form.getInputProps('note')}
          />
          {customer && (
            <Switch
              size={touch ? 'lg' : 'md'}
              label={t('customers.active')}
              description={t('customers.activeHelp')}
              {...form.getInputProps('isActive', { type: 'checkbox' })}
            />
          )}
          {error && !FIELD_ERRORS.includes(error.code) && (
            <ErrorAlert>{t(`errors.${error.code}`)}</ErrorAlert>
          )}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('customers.cancel')}
            </Button>
            <Button type="submit" loading={saving} disabled={Boolean(customer) && !form.isDirty()}>
              {customer ? t('customers.saveChanges') : t('customers.add')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
