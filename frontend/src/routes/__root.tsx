import { createRootRoute, Outlet } from '@tanstack/react-router';

import { NotFound } from '@/app/shell/NotFound';

export const Route = createRootRoute({
  component: Outlet,
  notFoundComponent: NotFound,
});
