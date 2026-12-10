import {
  Button,
  Card,
  Group,
  Input,
  SegmentedControl,
  Stack,
  Switch,
  TextInput,
  Title,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { getCatalogSettingsRetrieveQueryKey, useCatalogSettingsUpdate } from '@/api/hisabsar';
import type { CatalogSettings, PatchedCatalogSettingsUpdateRequest } from '@/api/model';
import { useTouchMode } from '@/app/touch-mode';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { formatPhone, phoneDigits } from '@/lib/phone';
import { isTikTokUrl } from '@/lib/tiktok';

const MOBILE = /^9\d{9}$/; // WhatsApp reaches mobiles only, as the server checks

function valuesOf(settings: CatalogSettings) {
  return {
    on: settings.on,
    prices: settings.prices,
    whatsapp: settings.whatsapp ? formatPhone(settings.whatsapp) : '',
    tiktok: settings.tiktok,
  };
}

interface CatalogSettingsFormProps {
  settings: CatalogSettings;
  /** The shop's phone (Settings → Shop), used when no WhatsApp number is given. */
  shopPhone: string;
  canEdit: boolean;
}

/** On or off, prices or "Ask for price" (Q32), the WhatsApp number (Q35) and the TikTok profile. */
export function CatalogSettingsForm({ settings, shopPhone, canEdit }: CatalogSettingsFormProps) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const queryClient = useQueryClient();
  const update = useCatalogSettingsUpdate();
  const titleId = useId();
  const form = useForm({
    initialValues: valuesOf(settings),
    validate: {
      whatsapp: (v) => {
        if (!v.trim()) return null;
        const digits = phoneDigits(v);
        return digits && MOBILE.test(digits) ? null : t('onlineCatalog.whatsappInvalid');
      },
      tiktok: (v) => (!v.trim() || isTikTokUrl(v) ? null : t('onlineCatalog.tiktokInvalid')),
    },
  });

  const submit = form.onSubmit((values) => {
    const data: PatchedCatalogSettingsUpdateRequest = {};
    if (form.isDirty('on')) data.on = values.on;
    if (form.isDirty('prices')) data.prices = values.prices;
    if (form.isDirty('whatsapp')) data.whatsapp = values.whatsapp.trim();
    if (form.isDirty('tiktok')) data.tiktok = values.tiktok.trim();
    update.mutate(
      { data },
      {
        onSuccess: (saved) => {
          queryClient.setQueryData(getCatalogSettingsRetrieveQueryKey(), saved);
          const stored = valuesOf(saved);
          form.setValues(stored);
          form.resetDirty(stored);
          notifications.show({ message: t('onlineCatalog.saved'), withCloseButton: false });
        },
      },
    );
  });

  return (
    <Card component="form" onSubmit={submit} noValidate aria-labelledby={titleId}>
      <Stack gap="md">
        <Title order={2} size="h4" id={titleId}>
          {t('onlineCatalog.settings')}
        </Title>
        <Switch
          label={t('onlineCatalog.on')}
          description={t('onlineCatalog.onHelp')}
          disabled={!canEdit}
          {...form.getInputProps('on', { type: 'checkbox' })}
        />
        <Input.Wrapper
          id={`${titleId}-prices`}
          label={t('onlineCatalog.prices')}
          labelElement="div"
          description={t('onlineCatalog.pricesHelp')}
          size={touch ? 'lg' : 'sm'}
        >
          <SegmentedControl
            aria-labelledby={`${titleId}-prices-label`}
            aria-describedby={`${titleId}-prices-description`}
            disabled={!canEdit}
            data={[
              { value: 'show', label: t('onlineCatalog.pricesShow') },
              { value: 'ask', label: t('onlineCatalog.pricesAsk') },
            ]}
            value={form.values.prices}
            onChange={(v) => {
              form.setFieldValue('prices', v === 'ask' ? 'ask' : 'show');
            }}
            fullWidth
            maw="24rem"
          />
        </Input.Wrapper>
        <TextInput
          type="tel"
          inputMode="tel"
          label={t('onlineCatalog.whatsapp')}
          description={
            shopPhone
              ? t('onlineCatalog.whatsappHelp', { phone: shopPhone })
              : t('onlineCatalog.whatsappHelpNoPhone')
          }
          placeholder={shopPhone || undefined}
          maxLength={20}
          readOnly={!canEdit}
          translate="no"
          maw="24rem"
          {...form.getInputProps('whatsapp')}
        />
        <TextInput
          type="url"
          inputMode="url"
          label={t('onlineCatalog.tiktok')}
          description={t('onlineCatalog.tiktokHelp')}
          placeholder="https://www.tiktok.com/@…"
          maxLength={300}
          readOnly={!canEdit}
          translate="no"
          {...form.getInputProps('tiktok')}
        />
        {update.error && <ErrorAlert>{t(`errors.${update.error.code}`)}</ErrorAlert>}
        {canEdit && (
          <Group justify="flex-end">
            <Button type="submit" disabled={!form.isDirty()} loading={update.isPending}>
              {t('onlineCatalog.save')}
            </Button>
          </Group>
        )}
      </Stack>
    </Card>
  );
}
