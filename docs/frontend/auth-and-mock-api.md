# Login and the mock API

## What

- **Owner login with 2FA.** Email and password, then a 6-digit code from an authenticator app. One
  screen, two steps, at `/login`.
- **Route guard.** Every page except `/login` needs a session. Logged-out visitors are sent to login
  and brought back to the page they asked for.
- **Contract-first API.** `frontend/openapi.yaml` describes the four auth endpoints. Orval generates
  typed hooks from it into `src/api/`.
- **Mock API.** Until Django exists, MSW answers those endpoints in the browser (dev) and in Node
  (tests), from `src/mocks/`.

## Why

- **The UI never changes when the real API arrives.** Screens call generated hooks such as
  `useAuthLogin`. In Phase 0b, drf-spectacular produces a schema compatible with `openapi.yaml`, MSW
  is switched off, and the same hooks talk to Django (ADR 0001).
- **The mock behaves like the real server.** It counts failed logins, locks after 5 (django-axes),
  requires 2FA for the owner, and refuses unknown shops. Tests therefore cover real behaviour, not
  happy paths only.
- **Permissions, not roles.** The session carries permission codes. The owner has them all. Cashier
  and Manager arrive later as other sets, with no UI rewrite (ADR 0007).

## How

### Try it

`make dev`, open `http://femina.localhost:5173`, and sign in with the demo owner:

| Field | Value |
| --- | --- |
| Email | `owner@femina.test` |
| Password | `femina-demo-2083` |
| 2FA code | `123456` |

In dev, the login screen also shows **Fill in the demo owner** and **Fill in the demo code** buttons.
They fill the fields (you still press Sign in and Verify), so a manual check never fails on a
password-manager autofill, a pasted look-alike dash or a non-English keyboard layout. They come from
the dev-only mock startup in `main.tsx`, never from a static import, and CI fails if the demo
credentials appear in the production build.

Five wrong passwords lock sign-in. Clear the browser's session storage to reset the mock.

### Pieces

| File | Role |
| --- | --- |
| `openapi.yaml` | The contract: request and response shapes, and the problem `code`s |
| `orval.config.ts` → `src/api/` | Generated hooks and types. Never edit; run `make client` |
| `src/lib/api-client.ts` | The only `fetch`: same-origin cookies, Django CSRF header on writes, problem+json → `ApiError` |
| `src/app/query-client.ts` | TanStack Query: retries only network and 5xx errors, never 4xx |
| `src/routes/_authed.tsx` | Guard: loads the session before rendering, redirects to `/login` if it is missing |
| `src/routes/login.tsx` | Login route; `?redirect=` is checked by `safeRedirect` |
| `src/features/auth/` | `LoginScreen`, `useSession`, `hasPermission`, `safeRedirect` |
| `src/mocks/` | Fixtures, handlers, browser worker (dev), Node server (tests) |

### Errors

The server answers errors as RFC 9457 problem+json with a stable `code`. `apiFetch` turns them into
`ApiError`, and the UI shows `t('auth.errors.<code>')`, so every message exists in English and Nepali
and none is server text shown raw.

| Code | When |
| --- | --- |
| `invalid_credentials` | Wrong email or password. The same answer for both, so accounts cannot be probed |
| `account_locked` | 5 failed passwords |
| `invalid_otp` | Wrong 6-digit code |
| `not_authenticated` | No session, or the pending 2FA step expired |
| `tenant_not_found` | No shop at this subdomain; the app shows "Shop not found" |
| `network_error` | Server unreachable |

### Security notes

- The shop is never sent by the frontend. The server reads it from the Host header.
- `safeRedirect` only allows same-site paths, so `/login?redirect=https://evil.example` goes home.
- Logging out clears the whole query cache, so the next person at the counter sees nothing.
- MSW and the demo fixtures load only in dev (`import.meta.env.DEV`) and are not in production
  builds.

## Questions

**Why one `/login` URL instead of `/login/2fa`?** A separate 2FA URL could be opened without a pending
login. One screen with two steps cannot get into that state.

**Why doesn't the code submit itself on the 6th digit?** Plan §12.5 rule 7: nothing auto-submits unless
the shop turns it on. After a wrong code, focus returns to the first box so the next try is quick.

**Where are recovery codes and "forgot password"?** Not built in Phase 0a. They need the real backend
(django-otp static tokens, email). They arrive with Phase 0b.
