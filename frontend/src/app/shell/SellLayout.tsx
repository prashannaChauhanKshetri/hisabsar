import { AppShell, Tooltip } from '@mantine/core';
import { IconArrowLeft } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { SyncBadge } from '@/components/ui/SyncBadge';
import { useSession } from '@/features/auth/session';
import { useDevice } from '@/lib/device';

import { OfflineSync } from '../offline-sync';
import { useTouchMode } from '../touch-mode';

import { RouterActionIcon } from '@/components/ui/RouterLinks';
import { TopBar } from './TopBar';

/**
 * Full-screen layout for the Sell (POS) route: no sidebar, slim top bar, every pixel for the cart and
 * catalog on a 13-inch laptop (plan §12.6).
 */
export function SellLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { name: shopName, logoUrl } = useSession().tenant;
  const registerCode = useDevice((s) => s.register?.code ?? null);
  const touch = useTouchMode();

  return (
    <AppShell header={{ height: touch ? 56 : 48 }} padding="md">
      <AppShell.Header>
        <TopBar
          shopName={shopName}
          logoUrl={logoUrl}
          registerCode={registerCode}
          status={<SyncBadge />}
          leading={
            <Tooltip label={t('nav.backHome')}>
              <RouterActionIcon to="/" variant="subtle" color="teal" aria-label={t('nav.backHome')}>
                <IconArrowLeft size={22} stroke={1.75} />
              </RouterActionIcon>
            </Tooltip>
          }
        />
      </AppShell.Header>
      <AppShell.Main>{children}</AppShell.Main>
      <OfflineSync />
    </AppShell>
  );
}
