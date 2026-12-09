import { readFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';

import { defineConfig, type ProxyOptions } from 'vite';

// Used by `make phone` only (scripts/phone.sh): serves the built app to phones and laptops on the
// same Wi-Fi. HTTPS because browsers give the camera only to secure pages.
//
// The shop comes from the address, as in production: https://femina.192-168-1-32.sslip.io:5174 is
// Femina (sslip.io is a public name service that points such names at that IP). Django runs on
// this computer and knows shops as <shop>.localhost, so the proxy passes the shop on that way. A bare
// IP address names no shop; it opens Femina (local development only).
const cert = process.env['PHONE_CERT'] ?? '';
const FALLBACK_SHOP = 'femina';

function shopOf(request: IncomingMessage): string {
  // HTTPS here is HTTP/2, where the address comes as ":authority", not "host".
  const authority = request.headers[':authority'] ?? request.headers.host ?? '';
  const hostname = (Array.isArray(authority) ? authority[0] : authority)?.split(':')[0] ?? '';
  const first = hostname.split('.')[0] ?? '';
  const isIp = /^\d+(\.\d+){3}$/.test(hostname);
  return !isIp && /^[a-z0-9-]+$/.test(first) ? first : FALLBACK_SHOP;
}

const django: ProxyOptions = {
  target: 'http://localhost:8000',
  configure: (proxy) => {
    proxy.on('proxyReq', (proxyRequest, request) => {
      const django = `${shopOf(request)}.localhost:8000`;
      proxyRequest.setHeader('host', django);
      proxyRequest.setHeader('origin', `http://${django}`);
    });
  },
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
