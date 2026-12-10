import { Button, Card, Group, SimpleGrid, Stack, Switch, Textarea, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { useProductsUpdate } from '@/api/hisabsar';
import type { Product } from '@/api/model';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { isTikTokUrl } from '@/lib/tiktok';

import { productSaved } from './api';
import { CategorySelect } from './CategorySelect';
import { FabricInput } from './FabricInput';

interface ProductDetailsFormProps {
  product: Product;
  canEdit: boolean;
}

/**
 * Name, Nepali name, category, fabric, description, "on sale", and the online catalog (shown or
 * not, a TikTok video). The design code is shown but fixed.
 */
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
      description: product.description,
      isActive: product.isActive,
      showOnline: product.showOnline,
      tiktokUrl: product.tiktokUrl,
    },
    validate: {
      name: (v) => (v.trim() ? null : t('products.nameRequired')),
      tiktokUrl: (v) => (!v.trim() || isTikTokUrl(v) ? null : t('products.tiktokInvalid')),
    },
  });

  const submit = form.onSubmit((values) => {
    const data = {
      ...values,
      name: values.name.trim(),
      nameNe: values.nameNe.trim(),
      fabric: values.fabric.trim(),
      description: values.description.trim(),
      tiktokUrl: values.tiktokUrl.trim(),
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
        <SimpleGrid minColWidth="12rem" autoFlow="auto-fit">
          <TextInput
            label={t('products.code')}
            description={t('products.codeLocked')}
            value={product.code}
            readOnly
          />
          <TextInput
            required
            label={t('products.name')}
            maxLength={120}
            readOnly={!canEdit}
            {...form.getInputProps('name')}
          />
          <TextInput
            lang="ne"
            label={t('products.nameNe')}
            maxLength={120}
            readOnly={!canEdit}
            {...form.getInputProps('nameNe')}
          />
        </SimpleGrid>
        <SimpleGrid minColWidth="12rem" autoFlow="auto-fit">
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
        </SimpleGrid>
        <Textarea
          label={t('products.description')}
          description={t('products.descriptionHelp')}
          autosize
          minRows={2}
          maxRows={6}
          maxLength={1000}
          readOnly={!canEdit}
          {...form.getInputProps('description')}
        />
        <Switch
          label={t('products.active')}
          description={t('products.activeHelp')}
          disabled={!canEdit}
          {...form.getInputProps('isActive', { type: 'checkbox' })}
        />
        <Switch
          label={t('products.showOnline')}
          description={t('products.showOnlineHelp')}
          disabled={!canEdit}
          {...form.getInputProps('showOnline', { type: 'checkbox' })}
        />
        <TextInput
          type="url"
          inputMode="url"
          label={t('products.tiktokVideo')}
          description={t('products.tiktokVideoHelp')}
          placeholder="https://www.tiktok.com/@…/video/…"
          maxLength={300}
          readOnly={!canEdit}
          translate="no"
          {...form.getInputProps('tiktokUrl')}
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
