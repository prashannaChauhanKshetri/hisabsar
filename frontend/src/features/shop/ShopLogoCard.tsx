import { Button, Card, FileButton, Group, Stack, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconTrash, IconUpload } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useShopLogoCreate, useShopLogoDestroy } from '@/api/hisabsar';
import type { Shop } from '@/api/model';
import { hs } from '@/app/tokens';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { ShopAvatar } from '@/components/ui/ShopAvatar';

import { shopSaved } from './api';

/** What the server accepts (it checks the content, not the name); the picker only narrows the list. */
const ACCEPT = 'image/png,image/jpeg,image/webp';
const MAX_BYTES = 5 * 1024 * 1024;

interface ShopLogoCardProps {
  shop: Shop;
}

/** The shop's own logo, shown in the top bar, on the sign-in page and on bills. Saved at once. */
export function ShopLogoCard({ shop }: ShopLogoCardProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const upload = useShopLogoCreate();
  const remove = useShopLogoDestroy();
  const headingId = useId();
  // Checked here too, so a 20 MB photo is not sent over shop Wi-Fi only to be refused.
  const [tooBig, setTooBig] = useState(false);
  const busy = upload.isPending || remove.isPending;
  const error = tooBig ? 'image_too_large' : (upload.error?.code ?? remove.error?.code ?? null);

  const choose = (file: File | null) => {
    if (!file) return;
    remove.reset();
    upload.reset();
    setTooBig(file.size > MAX_BYTES);
    if (file.size > MAX_BYTES) return;
    upload.mutate(
      { data: { file } },
      {
        onSuccess: (saved) => {
          shopSaved(queryClient, saved);
          notifications.show({ message: t('shop.logoSaved'), withCloseButton: false });
        },
      },
    );
  };

  return (
    <Card component="section" aria-labelledby={headingId}>
      <Title order={4} id={headingId} mb="md">
        {t('shop.logo')}
      </Title>
      <Group gap="lg" align="center" wrap="wrap">
        <ShopAvatar name={shop.name} src={shop.logoUrl} size={72} />
        <Stack gap="sm" flex={1} miw="14rem">
          <Text size="sm" c={hs('text2')}>
            {shop.logoUrl ? t('shop.logoHelp') : t('shop.logoNone')}
          </Text>
          <Group gap="sm">
            <FileButton onChange={choose} accept={ACCEPT}>
              {(props) => (
                <Button
                  {...props}
                  variant="default"
                  leftSection={<IconUpload size={18} stroke={1.75} />}
                  loading={upload.isPending}
                  disabled={busy}
                >
                  {shop.logoUrl ? t('shop.logoChange') : t('shop.logoUpload')}
                </Button>
              )}
            </FileButton>
            {shop.logoUrl && (
              <Button
                variant="subtle"
                color="maroon"
                leftSection={<IconTrash size={18} stroke={1.75} />}
                loading={remove.isPending}
                disabled={busy}
                onClick={() => {
                  upload.reset();
                  setTooBig(false);
                  remove.mutate(undefined, {
                    onSuccess: (saved) => {
                      shopSaved(queryClient, saved);
                      notifications.show({
                        message: t('shop.logoRemoved'),
                        withCloseButton: false,
                      });
                    },
                  });
                }}
              >
                {t('shop.logoRemove')}
              </Button>
            )}
          </Group>
          {error && <ErrorAlert>{t(`errors.${error}`)}</ErrorAlert>}
        </Stack>
      </Group>
    </Card>
  );
}
