import { AppShell, useMantineTheme } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import type { ReactNode } from 'react';

import { usePreferences } from '@/lib/preferences';
import { SyncBadge } from '@/components/ui/SyncBadge';
import { tenantSlugFromHost } from '@/lib/tenant';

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
  // Phase 0 shows the subdomain; the shop's real name comes from /auth/me once login exists.
  const shopName = tenantSlugFromHost(window.location.hostname) ?? '';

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
        <TopBar shopName={shopName} status={<SyncBadge />} />
      </AppShell.Header>
      <Sidebar />
      <AppShell.Main>{children}</AppShell.Main>
      <BottomTabs />
      <AppSpotlight />
    </AppShell>
  );
}
