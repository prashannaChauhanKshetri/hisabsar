/**
 * Where to go after login, from the `?redirect=` parameter.
 *
 * SECURITY: only same-site paths are allowed. Without this check, a crafted link such as
 * /login?redirect=https://evil.example would send a freshly logged-in owner to another site
 * (an "open redirect", OWASP). `//evil.example` and `/\evil.example` are treated by browsers as
 * other hosts, so they are rejected too.
 */
export function safeRedirect(target: string | undefined): string {
  if (!target?.startsWith('/')) return '/';
  if (target.startsWith('//') || target.startsWith('/\\')) return '/';
  if (target === '/login' || target.startsWith('/login?')) return '/';
  return target;
}
