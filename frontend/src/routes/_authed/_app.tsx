import { createFileRoute, Outlet } from '@tanstack/react-router';

import { AppLayout } from '@/app/shell/AppLayout';

// Pathless layout: every back-office page sits inside the sidebar + top bar shell.
// The login check lives one level up, in routes/_authed.tsx.
export const Route = createFileRoute('/_authed/_app')({
  component: () => (
    <AppLayout>
      <Outlet />
    </AppLayout>
  ),
});
