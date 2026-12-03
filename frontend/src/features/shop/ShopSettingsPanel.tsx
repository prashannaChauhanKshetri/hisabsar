import { Skeleton, Stack } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { useShopRetrieve } from '@/api/hisabsar';
import { ErrorAlert } from '@/components/ui/ErrorAlert';

import { ShopDetailsForm } from './ShopDetailsForm';
import { ShopLogoCard } from './ShopLogoCard';

interface ShopSettingsPanelProps {
  /** This device's register code, for the example bill number. */
  registerCode: string | null;
}

/** Settings → Shop: the logo (saved at once), then details and bill settings (one Save). */
export function ShopSettingsPanel({ registerCode }: ShopSettingsPanelProps) {
  const { t } = useTranslation();
  const shop = useShopRetrieve();

  if (shop.isPending) {
    return (
      <Stack gap="lg" aria-busy>
        <Skeleton h="8rem" radius="lg" />
        <Skeleton h="20rem" radius="lg" />
      </Stack>
    );
  }
  if (shop.isError) return <ErrorAlert>{t(`errors.${shop.error.code}`)}</ErrorAlert>;

  return (
    <Stack gap="lg">
      <ShopLogoCard shop={shop.data} />
      <ShopDetailsForm shop={shop.data} registerCode={registerCode} />
    </Stack>
  );
}
