import { Button, Card, Group, Skeleton, Stack, Text, Title } from '@mantine/core';
import { useClipboard } from '@mantine/hooks';
import { IconCheck, IconCloudOff, IconCopy, IconExternalLink } from '@tabler/icons-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { useCatalogSettingsRetrieve, useShopRetrieve } from '@/api/hisabsar';
import { hs } from '@/app/tokens';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';

import { CatalogProducts } from './CatalogProducts';
import { CatalogSettingsForm } from './CatalogSettingsForm';
import classes from './online-catalog.module.css';

/**
 * Online catalog (Phase 4.1): the owner chooses which kurthas customers see, and how the page
 * behaves. The public page itself, at /shop on the shop's own address, comes in 4.2.
 */
export function OnlineCatalogScreen({ canEdit }: { canEdit: boolean }) {
  const { t } = useTranslation();
  const settings = useCatalogSettingsRetrieve();
  const shop = useShopRetrieve();

  return (
    <>
      <PageHeader title={t('onlineCatalog.title')} />
      <Stack gap="md" maw="64rem">
        <Text c={hs('text2')} maw="40rem">
          {t('onlineCatalog.intro')}
        </Text>
        <CatalogLink />
        {settings.isPending || shop.isPending ? (
          <Skeleton h="22rem" radius="lg" />
        ) : settings.isError || shop.isError ? (
          <Card>
            <EmptyState
              icon={IconCloudOff}
              title={t('routeError.title')}
              description={t('routeError.body')}
              action={
                <Button
                  variant="default"
                  onClick={() => {
                    void settings.refetch();
                    void shop.refetch();
                  }}
                >
                  {t('routeError.retry')}
                </Button>
              }
            />
          </Card>
        ) : (
          <>
            <CatalogSettingsForm
              settings={settings.data}
              shopPhone={shop.data.phone}
              canEdit={canEdit}
            />
            <CatalogProducts shownCount={settings.data.shownCount} canEdit={canEdit} />
          </>
        )}
      </Stack>
    </>
  );
}

/** The address customers open: this shop's own subdomain, /shop. */
function CatalogLink() {
  const { t } = useTranslation();
  const clipboard = useClipboard({ timeout: 2000 });
  const titleId = useId();
  const url = `${window.location.origin}/shop`;
  return (
    <Card component="section" aria-labelledby={titleId}>
      <Group justify="space-between" gap="sm" wrap="wrap">
        <Stack gap={2} miw={0}>
          <Title order={2} size="h5" id={titleId}>
            {t('onlineCatalog.link')}
          </Title>
          <Text className={`hs-num ${classes.link ?? ''}`} c={hs('text')} translate="no">
            {url}
          </Text>
        </Stack>
        <Group gap="sm">
          <Button
            variant="default"
            leftSection={
              clipboard.copied ? (
                <IconCheck size={18} stroke={1.75} />
              ) : (
                <IconCopy size={18} stroke={1.75} />
              )
            }
            onClick={() => {
              clipboard.copy(url);
            }}
          >
            {clipboard.copied ? t('onlineCatalog.copied') : t('onlineCatalog.copy')}
          </Button>
          <Button
            component="a"
            href={url}
            target="_blank"
            rel="noopener"
            variant="default"
            leftSection={<IconExternalLink size={18} stroke={1.75} />}
          >
            {t('onlineCatalog.open')}
          </Button>
        </Group>
      </Group>
    </Card>
  );
}
