import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';

import '@/app/i18n';
import { Providers } from '@/app/providers';
import { createQueryClient } from '@/app/query-client';
import { createAppRouter } from '@/app/router';
import { getAuthMeQueryKey } from '@/api/hisabsar';
import { usePreferences } from '@/lib/preferences';
import { OWNER_SESSION } from '@/mocks/fixtures';

/** Renders the real app at `path`, logged in as the demo owner. */
async function renderAt(path: string) {
  const queryClient = createQueryClient();
  queryClient.setQueryData(getAuthMeQueryKey(), OWNER_SESSION);
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }));
  await act(() => router.load());
  render(
    <Providers env="test" queryClient={queryClient}>
      <RouterProvider router={router} />
    </Providers>,
  );
  return router;
}

const sidebar = () => screen.getByRole('navigation', { name: 'Main navigation' });

describe('app shell', () => {
  afterEach(() => {
    act(() => {
      usePreferences.setState({ language: 'en', sidebarCollapsed: false });
    });
  });

  it('shows the sidebar with every module and marks the current one', async () => {
    await renderAt('/bills');
    const nav = sidebar();
    expect(within(nav).getAllByRole('link')).toHaveLength(13);
    expect(within(nav).getByRole('link', { name: 'Bills' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // Home is '/', which must not count as active on every page.
    expect(within(nav).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('shows an honest placeholder naming the phase that builds the module', async () => {
    await renderAt('/purchases');
    expect(screen.getByRole('heading', { name: 'Purchases is not built yet' })).toBeInTheDocument();
    expect(screen.getByText(/arrives in phase 2/)).toBeInTheDocument();
  });

  it('navigates when a sidebar link is clicked', async () => {
    const router = await renderAt('/');
    await userEvent.click(within(sidebar()).getByRole('link', { name: 'Stock' }));
    expect(router.state.location.pathname).toBe('/stock');
  });

  it('runs Sell full-screen: no sidebar, a way back home', async () => {
    await renderAt('/sell');
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Home' })).toHaveAttribute('href', '/');
  });

  it('shows "not found" with a way home for unknown addresses', async () => {
    await renderAt('/no-such-page');
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/');
  });

  it('switches the whole UI to Nepali from the top bar', async () => {
    await renderAt('/bills');
    await userEvent.click(screen.getByRole('button', { name: 'नेपालीमा हेर्नुहोस्' }));
    expect(screen.getByRole('heading', { name: 'बिलहरू अझै बनेको छैन' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('ne');
  });

  it('collapses the sidebar to icons, keeping accessible names, and remembers it', async () => {
    await renderAt('/bills');
    await userEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(within(sidebar()).getByRole('link', { name: 'Bills' })).toBeInTheDocument();
    expect(within(sidebar()).queryByText('Bills')).not.toBeInTheDocument();
    expect(usePreferences.getState().sidebarCollapsed).toBe(true);
  });
});
