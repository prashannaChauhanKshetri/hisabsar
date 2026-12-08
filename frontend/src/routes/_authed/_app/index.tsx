import { createFileRoute } from '@tanstack/react-router';
import { IconLock } from '@tabler/icons-react';
import { Card } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { hasPermission, useSession } from '@/features/auth/session';
import { HomeScreen } from '@/features/home/HomeScreen';

// Home = the owner's dashboard (plan §12.7.10, phase 2A).
export const Route = createFileRoute('/_authed/_app/')({
  component: HomeRoute,
});

function HomeRoute() {
  const { t } = useTranslation();
  const session = useSession();
  if (!hasPermission(session, 'reports.view')) {
    return (
      <>
        <PageHeader title={t('nav.home')} />
        <Card>
          <EmptyState
            icon={IconLock}
            title={t('home.notAllowedTitle')}
            description={t('home.notAllowedBody')}
          />
        </Card>
      </>
    );
  }
  return <HomeScreen />;
}
