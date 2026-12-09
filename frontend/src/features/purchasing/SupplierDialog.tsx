import { Button, Group, Modal, SimpleGrid, Stack, Switch, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { useSuppliersCreate, useSuppliersUpdate } from '@/api/hisabsar';
import type { PatchedSupplierInRequest, Supplier } from '@/api/model';
import { useTouchMode } from '@/app/touch-mode';
import { ErrorAlert } from '@/components/ui/ErrorAlert';

import { purchasingChanged } from './api';

const PAN = /^[0-9]{9}$/;

interface SupplierDialogProps {
  /** Null: a new supplier, perhaps starting from a name typed in a search. */
  supplier: Supplier | null;
  startName?: string;
  onClose: () => void;
  onSaved?: (supplier: Supplier) => void;
}

/** Add a supplier, or change one's details (or stop buying from it). */
export function SupplierDialog({
  supplier,
  startName = '',
  onClose,
  onSaved,
}: SupplierDialogProps) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const queryClient = useQueryClient();
  const create = useSuppliersCreate();
  const update = useSuppliersUpdate();
  const saving = create.isPending || update.isPending;
  const error = create.error ?? update.error;

  const form = useForm({
    initialValues: {
      name: supplier?.name ?? startName,
      phone: supplier?.phone ?? '',
      address: supplier?.address ?? '',
      panNo: supplier?.panNo ?? '',
      isActive: supplier?.isActive ?? true,
    },
    validate: {
      name: (v) => (v.trim() ? null : t('suppliers.nameRequired')),
      panNo: (v) => (!v.trim() || PAN.test(v.trim()) ? null : t('suppliers.panInvalid')),
    },
  });

  const done = (saved: Supplier) => {
    purchasingChanged(queryClient);
    notifications.show({ message: t('suppliers.saved'), withCloseButton: false });
    onSaved?.(saved);
    onClose();
  };
  const onError = (code: string) => {
    if (code === 'already_exists') form.setFieldError('name', t('suppliers.nameTaken'));
  };

  const submit = form.onSubmit((v) => {
    const values = {
      name: v.name.trim(),
      phone: v.phone.trim(),
      address: v.address.trim(),
      panNo: v.panNo.trim(),
    };
    if (!supplier) {
      create.mutate(
        { data: values },
        {
          onSuccess: done,
          onError: (e) => {
            onError(e.code);
          },
        },
      );
      return;
    }
    const data: PatchedSupplierInRequest = {};
    for (const key of ['name', 'phone', 'address', 'panNo'] as const) {
      if (form.isDirty(key)) data[key] = values[key];
    }
    if (form.isDirty('isActive')) data.isActive = v.isActive;
    update.mutate(
      { supplierId: supplier.id, data },
      {
        onSuccess: done,
        onError: (e) => {
          onError(e.code);
        },
      },
    );
  });

  return (
    <Modal
      opened
      onClose={onClose}
      title={supplier ? t('suppliers.editTitle', { name: supplier.name }) : t('suppliers.addTitle')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
      size="lg"
    >
      <form onSubmit={submit} noValidate>
        <Stack gap="md">
          <TextInput
            data-autofocus
            required
            label={t('suppliers.name')}
            maxLength={120}
            {...form.getInputProps('name')}
          />
          <SimpleGrid minColWidth="12rem" autoFlow="auto-fit">
            <TextInput
              type="tel"
              label={t('suppliers.phone')}
              maxLength={20}
              {...form.getInputProps('phone')}
            />
            <TextInput
              label={t('suppliers.pan')}
              description={t('suppliers.panHelp')}
              inputMode="numeric"
              maxLength={9}
              className="hs-num"
              {...form.getInputProps('panNo')}
            />
          </SimpleGrid>
          <TextInput
            label={t('suppliers.address')}
            maxLength={250}
            {...form.getInputProps('address')}
          />
          {supplier && (
            <Switch
              size={touch ? 'lg' : 'md'}
              label={t('suppliers.active')}
              description={t('suppliers.activeHelp')}
              {...form.getInputProps('isActive', { type: 'checkbox' })}
            />
          )}
          {error && error.code !== 'already_exists' && (
            <ErrorAlert>{t(`errors.${error.code}`)}</ErrorAlert>
          )}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('suppliers.cancel')}
            </Button>
            <Button type="submit" loading={saving} disabled={Boolean(supplier) && !form.isDirty()}>
              {supplier ? t('suppliers.saveChanges') : t('suppliers.add')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
