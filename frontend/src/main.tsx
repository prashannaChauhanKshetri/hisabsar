// Mantine's CSS goes into the `mantine` cascade layer so our own CSS overrides it cleanly.
import '@mantine/core/styles.layer.css';
import '@mantine/spotlight/styles.layer.css';
import '@mantine/notifications/styles.layer.css';
import '@mantine/dropzone/styles.layer.css';
import './app/fonts';
import './app/global.css';

import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { i18nReady } from './app/i18n';
import { Providers } from './app/providers';
import { createQueryClient } from './app/query-client';
import { createAppRouter } from './app/router';
import { setDemoLogin } from './lib/dev-demo';

/**
 * Dev only (dynamic imports inside the DEV check, so none of this is in production builds):
 * - the demo login for the "Fill in" button (the same owner `make seed` creates in Django);
 * - the mock API (MSW), unless VITE_API_MOCK=off, which uses the real Django API through the Vite
 *   proxy instead (`make dev-api`, with `make backend-dev` running).
 */
async function startDevTools(): Promise<void> {
  if (!import.meta.env.DEV) return;
  const { DEMO_OWNER } = await import('./mocks/fixtures');
  setDemoLogin(DEMO_OWNER);
  if (import.meta.env.VITE_API_MOCK === 'off') return;
  const { worker } = await import('./mocks/browser');
  await worker.start({ onUnhandledFrame: 'bypass', quiet: true });
}

// Built app only: in development the files change all the time.
if (import.meta.env.PROD) {
  void import('./app/app-updates').then(({ keepAppOnDevice }) => {
    keepAppOnDevice();
  });
}

const queryClient = createQueryClient();
const router = createAppRouter(queryClient);

const root = document.getElementById('root');
if (!root) throw new Error('index.html is missing <div id="root">');

// The language's strings are a separate file (app/i18n.ts): render once they are here.
void Promise.all([startDevTools(), i18nReady]).then(() => {
  createRoot(root).render(
    <StrictMode>
      <Providers queryClient={queryClient}>
        <RouterProvider router={router} />
      </Providers>
    </StrictMode>,
  );
});
