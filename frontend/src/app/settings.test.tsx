import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';

import '@/app/i18n';
import { getAuthMeQueryKey } from '@/api/hisabsar';
import { usePreferences } from '@/lib/preferences';
import { OWNER_SESSION } from '@/mocks/fixtures';

import { Providers } from './providers';
import { createQueryClient } from './query-client';
import { createAppRouter } from './router';

async function openSettings(path = '/settings') {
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

describe('Settings', () => {
  afterEach(() => {
    act(() => {
      usePreferences.setState({ calendarDisplay: 'bs', nepaliDigits: false, language: 'en' });
    });
  });

  it('opens on Display, and its controls change this device’s settings', async () => {
    await openSettings();
    expect(screen.getByRole('heading', { name: 'Display' })).toBeInTheDocument();

    const calendar = screen.getByRole('radiogroup', { name: 'Calendar' });
    await userEvent.click(within(calendar).getByLabelText('Both'));
    expect(usePreferences.getState().calendarDisplay).toBe('both');

    await userEvent.click(screen.getByRole('switch', { name: 'Nepali digits' }));
    expect(usePreferences.getState().nepaliDigits).toBe(true);
  });

  it('switches the whole UI language from the Language row', async () => {
    await openSettings();
    const language = screen.getByRole('radiogroup', { name: 'Language' });
    await userEvent.click(within(language).getByLabelText('नेपाली'));
    expect(await screen.findByRole('heading', { name: 'देखावट' })).toBeInTheDocument();
  });

  it('keeps the section in the URL, so Back and shared links work', async () => {
    const router = await openSettings();
    await userEvent.click(screen.getByRole('link', { name: 'Account' }));
    expect(router.state.location.search).toEqual({ section: 'account' });
    // The sidebar card also shows the name, so look inside the page content only.
    const page = within(screen.getByRole('main'));
    expect(page.getByText('Sunita Thapa')).toBeInTheDocument();
    expect(page.getByText('owner@femina.test')).toBeInTheDocument();
    expect(page.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
  });

  it('falls back to Display for an unknown section', async () => {
    await openSettings('/settings?section=nonsense');
    expect(screen.getByRole('heading', { name: 'Display' })).toBeInTheDocument();
  });
});
