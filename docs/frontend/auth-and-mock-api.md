# Login and the mock API

## What

- **Owner login.** Email and password at `/login`. No 2FA for now (ADR 0011).
- **Route guard.** Every page except `/login` needs a session. Logged-out visitors are sent to login
  and brought back to the page they asked for.
- **Generated API client.** `frontend/openapi.yaml` is generated from the Django code
  (`make schema`). Orval turns it into typed hooks in `src/api/` (`make client`). Never edit either.
- **Two ways to run in dev.** Against the real Django API (`make dev`, the default) or against the
  mock (`make dev-mock`: MSW, login only, no backend needed). Unit tests use the mock; end-to-end
  tests use the real API.

## Why

- **The UI never changes when the real API arrives.** Screens call generated hooks such as
  `useAuthLogin`. In Phase 0b, drf-spectacular produces a schema compatible with `openapi.yaml`, MSW
  is switched off, and the same hooks talk to Django (ADR 0001).
- **The mock behaves like the real server.** It counts failed logins, locks after 5 (django-axes),
  and refuses unknown shops. Tests therefore cover real behaviour, not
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

In dev, the login screen also shows a **Fill in the demo owner** button.
It fills the fields (you still press Sign in), so a manual check never fails on a
password-manager autofill, a pasted look-alike dash or a non-English keyboard layout. They come from
the dev-only mock startup in `main.tsx`, never from a static import, and CI fails if the demo
credentials appear in the production build.

Five wrong passwords lock sign-in. Clear the browser's session storage to reset the mock.

### Against the real backend

```bash
make db-up && make migrate && make seed   # once: database, tables, demo shop and owner
make backend-dev                          # terminal 1: Django on :8000
make dev                                  # terminal 2: the app, against the real API
make e2e                                  # or: the browser suite (5 devices) against it
```

Vite forwards `/api` to Django and keeps the `femina.localhost` host, so Django resolves the shop,
the session cookie and CSRF exactly as in production.

### When the API changes

`make schema && make client`. Typecheck then shows every place the frontend must follow. For
example, a new error code fails to compile until both languages translate it. CI fails if the
committed schema or client differ from what the code generates.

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
| `not_authenticated` | No session |
| `tenant_not_found` | No shop at this subdomain; the app shows "Shop not found" |
| `network_error` | Server unreachable |

### Security notes

- The shop is never sent by the frontend. The server reads it from the Host header.
- `safeRedirect` only allows same-site paths, so `/login?redirect=https://evil.example` goes home.
- Logging out clears the whole query cache, so the next person at the counter sees nothing.
- MSW and the demo fixtures load only in dev (`import.meta.env.DEV`) and are not in production
  builds.

## Questions

**Why no 2FA?** The owner decided against an authenticator for now (ADR 0011). The ADR lists what
still protects the login, and it should be revisited before the app goes on the internet.

**Where is "forgot password"?** It needs email sending from the real backend. Not built yet.
