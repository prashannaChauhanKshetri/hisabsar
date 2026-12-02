import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Dev server note: open http://femina.localhost:5173. Vite allows `*.localhost` hosts by default,
// and the subdomain is how the app (and later the API) knows which shop it is serving.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { target: 'es2023', sourcemap: true },
});
