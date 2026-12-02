import { IconMapOff } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/ui/EmptyState';

import { RouterButton } from '@/components/ui/RouterLinks';

export function NotFound() {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={IconMapOff}
      title={t('notFound.title')}
      description={t('notFound.body')}
      action={<RouterButton to="/">{t('notFound.action')}</RouterButton>}
    />
  );
}
