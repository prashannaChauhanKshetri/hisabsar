import { readFileSync } from 'node:fs';

import { defineConfig } from 'vite';

// Used by `make phone` only (scripts/phone.sh): serves the built app to a phone on the same Wi-Fi.
// HTTPS because browsers give the camera only to secure pages. The phone opens an IP address, which
// names no shop, so the proxy tells Django it is Femina (local development only).
const cert = process.env['PHONE_CERT'] ?? '';
const django = {
  target: 'http://localhost:8000',
  headers: { host: 'femina.localhost:8000', origin: 'http://femina.localhost:8000' },
};

export default defineConfig({
  preview: {
    host: true,
    port: 5174,
    strictPort: true,
    https: { cert: readFileSync(`${cert}.pem`), key: readFileSync(`${cert}.key`) },
    proxy: { '/api': django, '/media': django },
  },
});
