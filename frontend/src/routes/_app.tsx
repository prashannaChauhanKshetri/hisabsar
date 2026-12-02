import { createFileRoute, Outlet } from '@tanstack/react-router';

import { AppLayout } from '@/app/shell/AppLayout';

// Pathless layout: every back-office page sits inside the sidebar + top bar shell.
// Phase 0a step 10 adds the login check here (beforeLoad → redirect to /login).
export const Route = createFileRoute('/_app')({
  component: () => (
    <AppLayout>
      <Outlet />
    </AppLayout>
  ),
});
