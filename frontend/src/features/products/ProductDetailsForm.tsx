import { Button, Card, Group, Stack, Switch, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { useProductsUpdate } from '@/api/hisabsar';
import type { Product } from '@/api/model';
import { ErrorAlert } from '@/components/ui/ErrorAlert';

import { productSaved } from './api';
import { CategorySelect } from './CategorySelect';
import { FabricInput } from './FabricInput';

interface ProductDetailsFormProps {
  product: Product;
  canEdit: boolean;
}

/** Name, Nepali name, category, fabric and "on sale". The design code is shown but fixed. */
export function ProductDetailsForm({ product, canEdit }: ProductDetailsFormProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const update = useProductsUpdate();
  const form = useForm({
    initialValues: {
      name: product.name,
      nameNe: product.nameNe,
      categoryId: product.categoryId,
      fabric: product.fabric,
      isActive: product.isActive,
    },
    validate: { name: (v) => (v.trim() ? null : t('products.nameRequired')) },
  });

  const submit = form.onSubmit((values) => {
    const data = {
      ...values,
      name: values.name.trim(),
      nameNe: values.nameNe.trim(),
      fabric: values.fabric.trim(),
    };
    update.mutate(
      { productId: product.id, data },
      {
        onSuccess: (saved) => {
          productSaved(queryClient, saved);
          form.resetDirty(data); // "Save changes" goes quiet until the next edit
          notifications.show({ message: t('products.changesSaved'), withCloseButton: false });
        },
      },
    );
  });

  return (
    <Card component="form" onSubmit={submit} noValidate maw="64rem">
      <Stack gap="md">
        <Group grow align="flex-start" wrap="wrap">
          <TextInput
            miw="12rem"
            label={t('products.code')}
            description={t('products.codeLocked')}
            value={product.code}
            readOnly
          />
          <TextInput
            required
            miw="12rem"
            label={t('products.name')}
            maxLength={120}
            readOnly={!canEdit}
            {...form.getInputProps('name')}
          />
          <TextInput
            miw="12rem"
            lang="ne"
            label={t('products.nameNe')}
            maxLength={120}
            readOnly={!canEdit}
            {...form.getInputProps('nameNe')}
          />
        </Group>
        <Group grow align="flex-start" wrap="wrap">
          <CategorySelect
            disabled={!canEdit}
            value={form.values.categoryId}
            onChange={(id) => {
              form.setFieldValue('categoryId', id);
            }}
          />
          <FabricInput
            readOnly={!canEdit}
            value={form.values.fabric}
            onChange={(fabric) => {
              form.setFieldValue('fabric', fabric);
            }}
          />
        </Group>
        <Switch
          label={t('products.active')}
          description={t('products.activeHelp')}
          disabled={!canEdit}
          {...form.getInputProps('isActive', { type: 'checkbox' })}
        />
        {update.error && <ErrorAlert>{t(`errors.${update.error.code}`)}</ErrorAlert>}
        {canEdit && (
          <Group justify="flex-end">
            <Button type="submit" disabled={!form.isDirty()} loading={update.isPending}>
              {t('products.saveChanges')}
            </Button>
          </Group>
        )}
      </Stack>
    </Card>
  );
}
