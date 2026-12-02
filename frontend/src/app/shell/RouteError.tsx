import { Button } from '@mantine/core';
import { IconBuildingStore, IconCloudOff } from '@tabler/icons-react';
import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/ui/EmptyState';
import { ApiError } from '@/lib/api-client';

/** Shown when a page cannot load: an unknown shop address, or the server is unreachable. */
export function RouteError({ error }: ErrorComponentProps) {
  const { t } = useTranslation();
  const router = useRouter();

  if (error instanceof ApiError && error.code === 'tenant_not_found') {
    return (
      <EmptyState
        icon={IconBuildingStore}
        title={t('routeError.shopNotFoundTitle')}
        description={t('routeError.shopNotFoundBody')}
      />
    );
  }

  return (
    <EmptyState
      icon={IconCloudOff}
      title={t('routeError.title')}
      description={t('routeError.body')}
      action={
        <Button
          variant="default"
          onClick={() => {
            void router.invalidate();
          }}
        >
          {t('routeError.retry')}
        </Button>
      }
    />
  );
}
