import { AppShell, Tooltip } from '@mantine/core';
import { IconArrowLeft } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { SyncBadge } from '@/components/ui/SyncBadge';
import { useSession } from '@/features/auth/session';

import { RouterActionIcon } from './RouterLinks';
import { TopBar } from './TopBar';
import { UserMenu } from './UserMenu';

/**
 * Full-screen layout for the Sell (POS) route: no sidebar, slim top bar, every pixel for the cart and
 * catalog on a 13-inch laptop (plan §12.6).
 */
export function SellLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const shopName = useSession().tenant.name;

  return (
    <AppShell header={{ height: 48 }} padding="md">
      <AppShell.Header>
        <TopBar
          shopName={shopName}
          status={<SyncBadge />}
          account={<UserMenu />}
          leading={
            <Tooltip label={t('nav.backHome')}>
              <RouterActionIcon
                to="/"
                variant="subtle"
                color="slate"
                aria-label={t('nav.backHome')}
              >
                <IconArrowLeft size={20} stroke={1.75} />
              </RouterActionIcon>
            </Tooltip>
          }
        />
      </AppShell.Header>
      <AppShell.Main>{children}</AppShell.Main>
    </AppShell>
  );
}
