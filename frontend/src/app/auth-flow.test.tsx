// The whole login journey through the real router, query client and mock API.
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { http, HttpResponse } from 'msw';

import '@/app/i18n';
import { API_BASE } from '@/lib/api-client';
import { DEMO_OWNER, MAX_FAILED_LOGINS } from '@/mocks/fixtures';
import { server } from '@/mocks/node';

import { Providers } from './providers';
import { createQueryClient } from './query-client';
import { createAppRouter } from './router';

async function openApp(path: string) {
  const queryClient = createQueryClient();
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }));
  await act(() => router.load());
  render(
    <Providers env="test" queryClient={queryClient}>
      <RouterProvider router={router} />
    </Providers>,
  );
  return router;
}

async function submitPassword(email: string, password: string) {
  await userEvent.type(screen.getByLabelText(/^Email/), email);
  await userEvent.type(screen.getByLabelText(/^Password/), password);
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('login', () => {
  it('sends a logged-out visitor to login, then back to the page they wanted', async () => {
    const router = await openApp('/bills');
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toEqual({ redirect: '/bills' });

    await submitPassword(DEMO_OWNER.email, 'wrong-password');
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is wrong.');

    await userEvent.clear(screen.getByLabelText(/^Password/));
    await userEvent.type(screen.getByLabelText(/^Password/), DEMO_OWNER.password);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    // Step 2: TOTP. Wrong code first.
    expect(await screen.findByRole('heading', { name: 'Enter your 2FA code' })).toBeInTheDocument();
    const verify = screen.getByRole('button', { name: 'Verify' });
    expect(verify).toBeDisabled(); // nothing to submit until all 6 digits are in
    await userEvent.keyboard('654321');
    await userEvent.click(verify);
    expect(await screen.findByRole('alert')).toHaveTextContent('That code is not right.');

    await userEvent.keyboard(DEMO_OWNER.otp);
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/bills');
    });
    // The shop's real name now comes from the session, not the subdomain.
    expect(await screen.findByText('Femina')).toBeInTheDocument();
  });

  it(`locks sign-in after ${String(MAX_FAILED_LOGINS)} wrong passwords`, async () => {
    await openApp('/login');
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
      await submitPassword(DEMO_OWNER.email, `wrong-${String(i)}`);
      await screen.findByRole('alert');
      await userEvent.clear(screen.getByLabelText(/^Email/));
      await userEvent.clear(screen.getByLabelText(/^Password/));
    }
    // Even the right password is refused now.
    await submitPassword(DEMO_OWNER.email, DEMO_OWNER.password);
    expect(await screen.findByText(/Too many failed attempts/)).toBeInTheDocument();
  });

  it('checks the form before calling the server', async () => {
    await openApp('/login');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
  });

  it('logs out from the sidebar profile card and forgets the session', async () => {
    const router = await openApp('/login');
    await submitPassword(DEMO_OWNER.email, DEMO_OWNER.password);
    await screen.findByRole('heading', { name: 'Enter your 2FA code' });
    await userEvent.keyboard(DEMO_OWNER.otp);
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });

    // The profile card shows who is signed in, then Log out (owner's choice, reference layout).
    expect(await screen.findByText('Sunita Thapa')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });

    // Going back to a protected page needs a new login.
    await act(() => router.navigate({ to: '/bills' }));
    expect(router.state.location.pathname).toBe('/login');
  });

  it('shows "Shop not found" for an address with no shop', async () => {
    server.use(
      http.get(`${API_BASE}/auth/me`, () =>
        HttpResponse.json(
          { type: 't', title: 'Shop not found', status: 404, code: 'tenant_not_found' },
          { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    await openApp('/bills');
    expect(await screen.findByRole('heading', { name: 'Shop not found' })).toBeInTheDocument();
  });
});
