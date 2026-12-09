# 0016 — Security headers, leaked passwords and logging out everywhere

- **Status:** accepted
- **Date:** 2026-12-09
- **Decided by:** project owner (Q22, Q23, Q24 in `docs/plans/phase-3-hardening.md`)

## Context
Phase 3A checks the app against plan §10.2 and OWASP ASVS level 2 (`docs/security/asvs-l2.md`).
Several controls were missing: security headers on every answer, a check of new passwords against
known leaks, a way to end every session of a person, and an audit entry for each file downloaded.
The owner also decided, again, against two-factor sign-in (ADR 0011).

## Decision
- **Headers live in one file**, `infra/caddy/security-headers.caddy`. Caddy imports it in production
  (Phase 0c). The Vite preview server reads the same file, so the end-to-end tests run the built app
  under the production policy and fail on anything it blocks.
- **The Content-Security-Policy** allows scripts from the app's own files only, never inline ones
  (`public/color-scheme.js` is a file for this reason). Two allowances:
  - `'wasm-unsafe-eval'` in `script-src`, for the camera scanner's WebAssembly decoder (ADR 0013).
    It allows compiling WebAssembly, not JavaScript `eval()`.
  - `'unsafe-inline'` in `style-src`, because Mantine writes its theme into `<style>` tags at run
    time. Styles cannot run code; a nonce would need a server rendering each page, and the app is
    static files.
- **HSTS** for a year with subdomains, without `preload` for now: preloading is hard to undo and
  waits until the domains are final (0c).
- **Leaked passwords** are refused through the Pwned Passwords range API (k-anonymity): only the first
  5 characters of the password's SHA-1 hash leave the server. With no answer in 2 seconds the
  password is accepted, because the minimum length and the common-password list still apply.
- **Log out all devices** raises a counter on the user (`session_generation`) that is part of the
  hash every session carries; Django ends a session whose hash no longer matches. Each person can do
  it for their own sessions, and it ends this device's session too. A paired counter stays paired,
  and its waiting bills stay on it.
- **Two-factor sign-in stays out** (Q24). ADR 0011 stands; the leaked-password check, the lockout and
  logging out everywhere are what protect an owner's password instead.
- **Each Excel file downloaded** writes `report.downloaded` to the audit log.

## Consequences
- A new outside service (`api.pwnedpasswords.com`) is called when a password is set; it never sees
  the password. A firewall that blocks it only makes the check skip.
- A script injected into a page does not run, and no other site can frame the app.
- Adding a host (the R2 image host, Sentry) means editing the one Caddy file; the tests will show
  what it blocks until then.
- Logging out everywhere does not reach a device that is offline until it next talks to the server.
