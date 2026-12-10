import { rmSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

import { securityHeaders } from './security-headers';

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
      // Vite prints http://localhost:5173, an address with no shop in it, where login cannot work.
      // Send page visits there to the demo shop.
      name: 'hisabsar:localhost-to-demo-shop',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const isPage = req.headers.accept?.includes('text/html');
          if (!isPage || req.headers.host !== 'localhost:5173') return next();
          res.writeHead(302, { Location: `http://femina.localhost:5173${req.url ?? '/'}` }).end();
        });
      },
    },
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
    // Keeps the built app on the device, so it opens with no internet (src/app/app-updates.tsx).
    VitePWA({
      injectRegister: false,
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,wasm,woff2}'],
        globIgnores: ['mockServiceWorker.js'],
        // /shop is the public catalog, rendered by Django: never the app's offline page.
        navigateFallbackDenylist: [/^\/api\//, /^\/media\//, /^\/shop(\/|$)/],
        // Photos and the bill's logo, once seen. Every upload has its own address, so a copy never
        // goes out of date.
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/media/'),
            handler: 'CacheFirst',
            options: { cacheName: 'photos', expiration: { maxEntries: 1000 } },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    // Real API in dev (VITE_API_MOCK=off): forward /api to Django. changeOrigin stays false so Django
    // sees the original Host (femina.localhost:5173), which is how it knows the shop (plan §6), and
    // the browser's Origin matches it for the CSRF check.
    // /media: product photos, served by Django in development (Caddy or R2 in production).
    proxy: {
      '/api': { target: 'http://localhost:8000', changeOrigin: false },
      '/media': { target: 'http://localhost:8000', changeOrigin: false },
      // The public online catalog (Phase 4.2), server-rendered by Django.
      '/shop': { target: 'http://localhost:8000', changeOrigin: false },
    },
  },
  // Routes are code-split, so Vite's first scan from index.html misses libraries used only inside a
  // route (e.g. @mantine/dropzone). Found later, they make Vite re-bundle and reload the page in the
  // middle of a test. Scanning every app source up front avoids that.
  optimizeDeps: {
    entries: ['index.html', 'src/**/*.{ts,tsx}', '!src/**/*.{test,stories}.{ts,tsx}'],
  },
  // The built app is served with production's security headers (infra/caddy), so the end-to-end
  // tests that use it (security.spec.ts, offline.spec.ts) find anything the CSP would block. Not
  // the dev server: its hot reload runs inline scripts, which the CSP forbids.
  preview: { port: 4173, strictPort: true, headers: securityHeaders() },
  build: { target: 'es2023', sourcemap: true },
});
