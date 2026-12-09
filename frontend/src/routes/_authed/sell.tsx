import { createFileRoute } from '@tanstack/react-router';

import { IconCloudOff } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { SellLayout } from '@/app/shell/SellLayout';
import { EmptyState } from '@/components/ui/EmptyState';
import { useOfflineTooLong } from '@/features/auth/remembered-session';
import { hasPermission, useSession } from '@/features/auth/session';
import { SellScreen } from '@/features/sell/SellScreen';

// The POS. Outside the `_app` layout on purpose: full-screen, no sidebar (plan §12.6).
export const Route = createFileRoute('/_authed/sell')({
  component: SellRoute,
});

/** The route composes: features (sell, auth) never import each other. */
function SellRoute() {
  const { t } = useTranslation();
  const session = useSession();
  const offlineTooLong = useOfflineTooLong();
  return (
    <SellLayout>
      {offlineTooLong ? (
        // Goes away by itself: the sync in SellLayout keeps trying.
        <EmptyState
          icon={IconCloudOff}
          title={t('sell.offlineTooLongTitle')}
          description={t('sell.offlineTooLongBody')}
        />
      ) : (
        <SellScreen
          canSell={hasPermission(session, 'sales.create')}
          canGiveCredit={hasPermission(session, 'sales.credit')}
          canAddCustomers={hasPermission(session, 'customers.manage')}
          canAddProducts={hasPermission(session, 'catalog.edit')}
        />
      )}
    </SellLayout>
  );
}
