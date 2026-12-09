# 0011 — Password-only login for now (no 2FA)

- **Status:** accepted (departs from HISABSAR_PLAN.md §10.2 "TOTP required for owners")
- **Date:** 2026-12-02
- **Decided by:** project owner

## Context
The plan requires an authenticator code (TOTP) for owners. The owner decided not to use an
authenticator for now. A 2FA step that no one completes would block every login, and a contract that
still lists a 2FA endpoint the server does not have would drift from the real API.

## Decision
- Login is email + password. `POST /auth/login` logs in directly (`next: "done"`).
- Removed for now: the frontend 2FA step, `POST /auth/2fa/verify`, the `invalid_otp` code, the mock's
  fixed code. django-otp is not installed.
- Controls that stay:
  - Argon2id password hashing, minimum 10 characters.
  - django-axes lockout after 5 failures.
  - HttpOnly, Secure, SameSite session cookie with CSRF.
  - 12-hour idle timeout.
  - Append-only audit log of logins and logouts.
  - Tenant checked against the user's membership.

## Consequences
- Faster sign-in. An owner account is protected by its password alone.
- **Revisited 2026-12-09 (Phase 3A, Q24): the owner keeps password-only login.** In its place:
  leaked-password check, and log out all devices (ADR 0016).
- *Originally:* revisit before the app is reachable on the internet (Phase 0c deploy). The owner account can
  change prices, see costs and manage users, and a leaked password would expose all of it.
- Re-adding 2FA later: install django-otp, put `next: "otp"` back in the login response with a verify
  endpoint, and restore the login screen's second step (it exists in git history: `feat/auth-mock`).
