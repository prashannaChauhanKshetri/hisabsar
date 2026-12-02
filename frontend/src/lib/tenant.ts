// Which shop this page belongs to, read from the subdomain: femina.hisabsar.com → "femina".
//
// SECURITY: this is for display and for choosing what to show before login. It is never sent to the
// API. The server resolves the tenant from the Host header on its own and checks it against the
// user's membership (plan §6). Trusting a client-side value would let one shop read another's data.

/** Subdomains that are part of Hisabsar itself, not shops. */
const RESERVED = new Set(['app', 'www', 'api', 'img', 'admin', 'staging']);

/** Shop slug from a hostname, or null for the bare domain, a reserved name, or an IP address. */
export function tenantSlugFromHost(hostname: string): string | null {
  const labels = hostname.toLowerCase().split('.');
  // femina.localhost (dev) has 2 labels; femina.hisabsar.com has 3.
  const isLocal = labels.at(-1) === 'localhost';
  const minLabels = isLocal ? 2 : 3;
  if (labels.length < minLabels || /^\d+$/.test(labels.at(-1) ?? '')) return null;
  const slug = labels[0] ?? '';
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug) && !RESERVED.has(slug) ? slug : null;
}
