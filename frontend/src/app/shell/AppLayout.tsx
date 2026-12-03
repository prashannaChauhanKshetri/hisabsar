import { AppShell, useMantineTheme } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import type { ReactNode } from 'react';

import { usePreferences } from '@/lib/preferences';
import { SyncBadge } from '@/components/ui/SyncBadge';
import { useSession } from '@/features/auth/session';
import { useDevice } from '@/lib/device';

import { OfflineSync } from '../offline-sync';

import { AppSpotlight } from './AppSpotlight';
import { BottomTabs } from './BottomTabs';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

const HEADER_HEIGHT = 56;
const SIDEBAR_WIDTH = 248;
const SIDEBAR_COLLAPSED_WIDTH = 72;
const TAB_BAR_HEIGHT = 64;

/**
 * Back-office layout: sidebar from tablet width up, bottom tabs on phones (plan §12.6).
 * The Sell screen does not use this: it is full-screen (SellLayout).
 */
export function AppLayout({ children }: { children: ReactNode }) {
  const theme = useMantineTheme();
  const isPhone = !useMediaQuery(`(min-width: ${theme.breakpoints.md})`, false, {
    getInitialValueInEffect: false,
  });
  const collapsed = usePreferences((s) => s.sidebarCollapsed);
  const { name: shopName, logoUrl } = useSession().tenant;
  const registerCode = useDevice((s) => s.register?.code ?? null);

  return (
    <AppShell
      header={{ height: HEADER_HEIGHT }}
      navbar={{
        width: collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_WIDTH,
        breakpoint: 'md',
        collapsed: { mobile: true },
      }}
      footer={{ height: TAB_BAR_HEIGHT, collapsed: !isPhone }}
      padding="md"
    >
      <AppShell.Header>
        <TopBar
          shopName={shopName}
          logoUrl={logoUrl}
          registerCode={registerCode}
          status={<SyncBadge />}
        />
      </AppShell.Header>
      <Sidebar />
      <AppShell.Main>{children}</AppShell.Main>
      <OfflineSync />
      <BottomTabs />
      <AppSpotlight />
    </AppShell>
  );
}
