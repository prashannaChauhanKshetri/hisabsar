import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

/** Every `Name "value"` line of the Caddy snippet's header block, in order. */
export function parseCaddyHeaders(snippet: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const line of snippet.split('\n')) {
    const found = /^\s*([A-Za-z-]+)\s+"([^"]*)"\s*$/.exec(line);
    if (found?.[1] && found[2] !== undefined) headers[found[1]] = found[2];
  }
  return headers;
}

/** The headers production sends (infra/caddy/security-headers.caddy), for the preview server. */
export function securityHeaders(): Record<string, string> {
  const file = fileURLToPath(new URL('../infra/caddy/security-headers.caddy', import.meta.url));
  return parseCaddyHeaders(readFileSync(file, 'utf8'));
}
