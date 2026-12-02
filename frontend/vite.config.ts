import { rmSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Dev server note: open http://femina.localhost:5173. Vite allows `*.localhost` hosts by default,
// and the subdomain is how the app (and later the API) knows which shop it is serving.
export default defineConfig({
  plugins: [
    // Generates src/routeTree.gen.ts from src/routes/ and splits each route into its own chunk,
    // so the POS route does not pay for back-office code (plan §12.14: POS JS < 250 KB gzipped).
    // Must come before the React plugin.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    {
      // public/mockServiceWorker.js serves the dev mock API (MSW). Production never registers it,
      // so it must not ship either.
      name: 'hisabsar:drop-mock-worker',
      apply: 'build',
      closeBundle() {
        rmSync(fileURLToPath(new URL('./dist/mockServiceWorker.js', import.meta.url)), {
          force: true,
        });
      },
    },
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { target: 'es2023', sourcemap: true },
});
