// Mantine's CSS goes into the `mantine` cascade layer so our own CSS overrides it cleanly.
import '@mantine/core/styles.layer.css';
import '@mantine/spotlight/styles.layer.css';
import './app/fonts';
import './app/i18n';
import './app/global.css';

import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { Providers } from './app/providers';
import { createQueryClient } from './app/query-client';
import { createAppRouter } from './app/router';
import { setDemoLogin } from './lib/dev-demo';

/**
 * Until the Django API exists, dev uses the contract mock (ADR 0001). The dynamic import inside the
 * DEV check means MSW and the fixtures are left out of production builds entirely.
 */
async function startMockApi(): Promise<void> {
  if (!import.meta.env.DEV) return;
  const [{ worker }, { DEMO_OWNER }] = await Promise.all([
    import('./mocks/browser'),
    import('./mocks/fixtures'),
  ]);
  await worker.start({ onUnhandledFrame: 'bypass', quiet: true });
  setDemoLogin(DEMO_OWNER);
}

const queryClient = createQueryClient();
const router = createAppRouter(queryClient);

const root = document.getElementById('root');
if (!root) throw new Error('index.html is missing <div id="root">');

void startMockApi().then(() => {
  createRoot(root).render(
    <StrictMode>
      <Providers queryClient={queryClient}>
        <RouterProvider router={router} />
      </Providers>
    </StrictMode>,
  );
});
