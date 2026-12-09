# Security review: OWASP ASVS level 2

Phase 3A, 2026-12-09. Each requirement of the **OWASP Application Security Verification Standard
4.0.3, level 2** that applies to Hisabsar, where it is met, or what is still open. Plan §10 lists
the controls; ADRs 0011 and 0016 record the decisions. Requirements about technology Hisabsar does
not use (GraphQL, SOAP, LDAP, XML APIs, native code) are left out and named in each chapter.

| Mark | Meaning |
| --- | --- |
| **Met** | Built and tested. The *Where* column names the code or test. |
| **3A** | Met by this review's changes. |
| **0c** | Belongs to the server set-up (Caddy, Docker, Lightsail, backups). Written now where it can be, checked when 0c is built. |
| **Partly** | Some of it is met. The rest is said. |
| **Open** | Not met. Listed again at the end. |
| **Owner** | Not met, by the owner's decision. |
| **N/A** | Hisabsar has no such feature yet. Comes back into scope with that feature. |

## V1 Architecture, design and threat modelling

| # | Requirement | Mark | Where |
| --- | --- | --- | --- |
| 1.1.1 | A secure development lifecycle | Met | Plans approved before building (`docs/plans`), ADRs, CI gates (lint, types, tests, audits) |
| 1.1.2 | Threat modelling for each design change | Partly | Plan §10, the data-flow diagrams' trust boundaries; no written threat model per feature |
| 1.1.3 | Security limits in user stories | Met | Each phase plan's rules (permissions, append-only, idempotency) |
| 1.1.4 | Trust boundaries and data flows documented | Met | `docs/diagrams/dfd.md`, `architecture.md` (deployment) |
| 1.1.5 | High-level architecture documented | Met | `docs/diagrams/architecture.md` (components), plan §5 |
| 1.1.6 | Central, reused security controls | Met | `HasPerm`, `TenantModel` + RLS, `audit.services.record`, `NoStoreMiddleware` |
| 1.1.7 | A secure coding checklist for developers | Met | Non-negotiable rules in the repository's instructions; this file |
| 1.2.1 | Components run with least privilege | Partly | The app's database role cannot change tables or bypass RLS; a separate role migrates. Containers: 0c |
| 1.2.2 | Components authenticate to each other | 0c | Database password from the environment |
| 1.2.3 | One vetted authentication mechanism | Met | Django's authentication, `accounts.services.log_in` only |
| 1.2.4 | Every way in is equally strong | Met | One login; counters use the same session |
| 1.4.1 | Access control enforced on the server | Met | `HasPerm` on every view; `test_every_api_view_declares_its_permission` |
| 1.4.4 | One access control mechanism | Met | Permission codes on the role (`permission_codes.py`) |
| 1.4.5 | Access by feature, not role name | Met | The UI and API check codes, never role names (ADR 0007) |
| 1.5.1 | Input and output handling defined | Met | DRF serializers in, serializers and `MoneyText`/`DateText` out |
| 1.5.2 | No untrusted serialised objects | Met | JSON only |
| 1.5.3 | Input validated on the server | Met | Serializers and services; the server recomputes totals |
| 1.5.4 | Output encoded for its interpreter | Met | React escapes text; Excel cells written as values |
| 1.6.1–4 | Cryptographic keys managed | 0c | `SECRET_KEY` and passwords from `.env` (chmod 600), never in git |
| 1.7.1 | One logging format | Partly | Audit log rows; plain console logs until Sentry (0c) |
| 1.7.2 | Logs sent to a separate system | 0c | Sentry, without personal data (plan §10.2) |
| 1.8.1–2 | Sensitive data identified and protected | Partly | Costs and credit behind their own permissions; no written data classification |
| 1.9.1–2 | Encrypted, authenticated links between components | 0c | All on one host's Docker network |
| 1.10.1 | Source control with review | Met | git, one feature per branch, the owner merges |
| 1.11.1 | Business flows documented | Met | `docs/how-it-works/`, sequence and state diagrams |
| 1.11.2 | High-value flows safe against races | Met | `select_for_update`, advisory locks for bill numbers, idempotency keys |
| 1.12.2 | Uploads cannot run as content | Met | Photos re-encoded to WebP; `nosniff` (3A) |
| 1.14.3 | Dependencies checked in the build | 3A | `pip-audit` and, new, `pnpm audit` in CI |
| 1.14.6 | No unsupported client technology | Met | No Flash, ActiveX or Java applets |
| 1.14.1, .2, .4, .5 | Segregated, signed, automated, sandboxed deploys | 0c | Images built in CI only; deploys from release tags |

## V2 Authentication

Out of scope: one-time passwords, cryptographic and out-of-band authenticators (2.6 to 2.9) while
there is no second factor.

| # | Requirement | Mark | Where |
| --- | --- | --- | --- |
| MFA | Level 2 expects a second factor | Owner | ADR 0011, confirmed Q24 (2026-12-09). Instead: leaked-password check, lockout, log out all devices |
| 2.1.1 | Passwords of at least 12 characters | Open | Plan §10.2 sets 10 (`AUTH_PASSWORD_VALIDATORS`); question for the owner |
| 2.1.2 | 64 characters allowed, over 128 refused | Partly | Up to 256 accepted at login (`LoginSerializer`); nothing below 64 refused |
| 2.1.3 | No truncation | Met | Argon2id hashes the whole password |
| 2.1.4 | Any Unicode character | Met | Django; Nepali passwords work |
| 2.1.5 | Users can change their password | Open | No password screen yet ("comes later" in Settings) |
| 2.1.6 | Change needs the current password | N/A | With 2.1.5 |
| 2.1.7 | Leaked passwords refused | 3A | `accounts/passwords.py`, `test_passwords.py`; k-anonymity, 2 s, then skipped (ADR 0016) |
| 2.1.8 | A strength meter | N/A | With 2.1.5 |
| 2.1.9 | No composition rules | Met | Length, common list, similarity, leaks only |
| 2.1.10 | No forced rotation | Met | None |
| 2.1.11 | Paste and password managers work | Met | `autoComplete="username"` / `"current-password"` |
| 2.1.12 | The password can be shown | Met | Mantine `PasswordInput` eye button |
| 2.2.1 | Brute force slowed | Met | django-axes: 5 failures per email and IP, 15 minutes; `test_five_wrong_passwords_lock…` |
| 2.2.3 | Notice after a change to sign-in details | N/A | With 2.1.5 |
| 2.4.1 | Passwords stored with a strong, slow hash | Met | Argon2id first in `PASSWORD_HASHERS` |
| 2.4.2 | Salted | Met | Per-password salt (Django) |
| 2.4.5 | An extra secret ("pepper") | Open | Not done; low priority beside Argon2id |
| 2.5.1–7 | Password recovery | N/A | No "forgot password" yet; must follow these when built |
| 2.5.4 | No shared or default accounts | Partly | Each person has their own account. The demo password is for local data only: a real shop's owner gets their own at sign-up (0c) |
| 2.10.1–4 | Service secrets not in code | Met | Environment variables; no secret in git (checked by review, see Open) |

## V3 Session management

| # | Requirement | Mark | Where |
| --- | --- | --- | --- |
| 3.1.1 | No session token in the URL | Met | Cookie only |
| 3.2.1 | A new token at login | 3A (test) | Django `login()`; `test_login_gives_a_new_session_id` |
| 3.2.2 | At least 64 bits of entropy | Met | Django session keys, 32 random characters |
| 3.2.3 | Token kept in a safe cookie | Met | `HttpOnly`, `SameSite=Lax`, `Secure` in production |
| 3.3.1 | Logout ends the session | Met | `test_logout_ends_the_session_and_is_recorded` |
| 3.3.2 | Sign in again after a time | Partly | 12 h idle timeout. No absolute limit: a counter used all day stays in. Question for the owner |
| 3.3.3 | End other sessions after a password change | N/A | With 2.1.5; log out all devices exists |
| 3.3.4 | See and end one's sessions | Partly | **Log out all devices** (3A, `test_log_out_everywhere…`); no list of sessions |
| 3.4.1 | `Secure` cookie | Met | `settings/prod.py` |
| 3.4.2 | `HttpOnly` cookie | Met | `SESSION_COOKIE_HTTPONLY` |
| 3.4.3 | `SameSite` cookie | Met | `Lax` |
| 3.4.4 | `__Host-` cookie prefix | Open | Needs the CSRF cookie renamed in the app too; with 0c |
| 3.4.5 | Cookie path | Met | `/` on the shop's own subdomain |
| 3.7.1 | Sign in again before sensitive changes | N/A | No password or user management screens yet |

## V4 Access control

| # | Requirement | Mark | Where |
| --- | --- | --- | --- |
| 4.1.1 | Enforced on the server | Met | `HasPerm` |
| 4.1.2 | Users cannot change their own rights | Met | Permissions come from the role on the server |
| 4.1.3 | Least privilege | Met | Cost price, credit, reports, cash each need their own code |
| 4.1.5 | Fails closed | Met | No view without a permission (test); RLS returns nothing without a shop |
| 4.2.1 | No access to other shops' or others' records by ID | Met | RLS on every table, cross-tenant test on every endpoint (`docs/how-it-works/tenant-isolation.md`) |
| 4.2.2 | CSRF | Met | Django CSRF, also on login; `test_login_needs_the_csrf_token`, `test_log_out_everywhere_needs…` |
| 4.3.1 | Admin interfaces use a second factor | N/A | No Django admin; platform admin comes later |
| 4.3.2 | No directory listing | 0c | Caddy `file_server` without `browse` |

## V5 Validation, sanitisation and encoding

Out of scope: LDAP, XPath, OS commands, file inclusion, template engines, e-mail (5.2.3, 5.2.5,
5.3.7 to 5.3.10), memory safety (5.4, managed languages).

| # | Requirement | Mark | Where |
| --- | --- | --- | --- |
| 5.1.1 | Repeated parameters handled | Met | Query serializers |
| 5.1.2 | No mass assignment | Met | Serializers list their fields; services take dataclasses |
| 5.1.3–4 | Input checked against allow lists and types | Met | Serializers, choices, money as whole numbers |
| 5.1.5 | Redirects only to allowed places | Met | `safeRedirect` after login (`safe-redirect.test.ts`) |
| 5.2.1 | HTML input sanitised | Met | No HTML input; React escapes |
| 5.2.4 | No `eval()` | Met | The CSP forbids it (3A) |
| 5.2.6 | No server-side request forgery | Met | One fixed outbound address (leaked-password check) |
| 5.2.7 | SVG uploads | Met | Not accepted: photos decoded and re-encoded as WebP |
| 5.3.1–3 | Output encoded; cross-site scripting | Met | React; CSP without inline scripts (3A, `security.spec.ts`) |
| 5.3.4 | Database queries parameterised | Met | Django ORM; three raw statements, all fixed text (`locks.py`, health, `set_config`) |
| 5.3.6 | JSON built safely | Met | DRF renderer |
| (also) | Spreadsheet formulas from user text | Met | Text starting with `=` written as text (`test_text_that_looks_like_a_formula_stays_text`) |
| 5.5.2 | XML parsed safely | Met | Excel imports read with openpyxl and `defusedxml` installed; size and unpacked-size limits |
| 5.5.3 | No untrusted deserialisation | Met | JSON only |

## V7 Errors and logging

| # | Requirement | Mark | Where |
| --- | --- | --- | --- |
| 7.1.1 | No passwords or tokens in logs | Met | django-axes masks the email and IP in its log lines |
| 7.1.2 | No other sensitive data in logs | Partly | Access logs may carry search words (a customer's name). Decide with 0c's log set-up |
| 7.1.3 | Security events logged | Met | Audit log: logins, logouts, log out everywhere, prices, cancellations, returns, day close, imports, downloads (3A) |
| 7.1.4 | Enough to investigate | Met | Who, when, IP, browser, what |
| 7.2.1 | Every sign-in decision logged | Met | Audit `login`; axes records every failure |
| 7.2.2 | Access refusals logged | Partly | Django logs each 403 to the console; not in the audit log |
| 7.3.1 | Log entries cannot be forged by input | Met | Audit data is JSON fields |
| 7.3.3 | Logs protected | Met | Audit log append-only: the app's role has no UPDATE or DELETE |
| 7.3.4 | Clocks in sync | 0c | Lightsail time sync |
| 7.4.1 | A generic error, no details | Met | RFC 9457 problems with a stable `code`; `DEBUG = False` |
| 7.4.2–3 | Errors handled everywhere, with a last resort | Met | The problem handler (`core/problems.py`), the route error screen |

## V8 Data protection

| # | Requirement | Mark | Where |
| --- | --- | --- | --- |
| 8.1.1 | Server caches never keep sensitive answers | 3A | `Cache-Control: no-store` on every API answer (`NoStoreMiddleware`, `test_no_store.py`) |
| 8.1.2 | Cached copies on the device protected | Partly | By design the counter keeps its catalog and unsent bills (offline-first rule). Cleared of the session at logout, not of the unsent bills |
| 8.1.4 | Unusual numbers of requests noticed | Open | Only for logins (axes) |
| 8.1.5–6 | Backups, stored safely | 0c | Nightly encrypted `pg_dump` to R2; restore drill in 3D |
| 8.2.1 | Anti-caching headers | 3A | As 8.1.1 |
| 8.2.2–3 | Little sensitive data in the browser, cleared at logout | Partly | As 8.1.2. The remembered session holds the name and permissions, never the session token |
| 8.3.1 | Sensitive data in the body, not the URL | Partly | Searches (a name, a phone) go in the query string |
| 8.3.2 | A shop's data can be exported or deleted on request | Open | Plan §10.2; not built |
| 8.3.4 | Sensitive data and its policy identified | Partly | Costs, credit, phone numbers; no written policy |
| 8.3.5 | Access to sensitive data recorded | Partly | Files downloaded are recorded (3A); screens viewed are not |
| 8.3.8 | How long data is kept | Open | Financial records are kept (append-only); no rule for other personal data. Question for the owner, with tax rules (Q15) |

## V9 Communications

| # | Requirement | Mark | Where |
| --- | --- | --- | --- |
| 9.1.1–3 | TLS everywhere, modern versions and ciphers | 0c | Caddy's defaults (TLS 1.2+, automatic certificates); HSTS header written (3A) |
| 9.2.1 | Outbound TLS checked | Met | The leaked-password check uses https with certificate checks |
| 9.2.2 | TLS to the database | 0c | Same host, private Docker network |

## V10 Malicious code

| # | Requirement | Mark | Where |
| --- | --- | --- | --- |
| 10.2.1 | No hidden data collection | Met | The one outside call sends 5 hash characters, documented (ADR 0016) |
| 10.2.2 | No unneeded device permissions | 3A | `Permissions-Policy`: camera for this site only, everything else off |
| 10.3.1 | Updates arrive safely | Met | The service worker updates from the same address over HTTPS, and asks first |
| 10.3.2 | Code integrity | Met | Everything served from the app's own address; no outside scripts or fonts |
| 10.3.3 | No subdomain takeover | 0c | Wildcard DNS points only at the app |

## V11 Business logic

| # | Requirement | Mark | Where |
| --- | --- | --- | --- |
| 11.1.1 | Steps in order | Met | Day close, purchases, returns check their state |
| 11.1.2 | Human-speed limits | Open | Only logins are slowed |
| 11.1.3 | Limits per action | Partly | Amount checks ("more than is owed"); discount limits per role come with roles |
| 11.1.4 | Anti-automation on business actions | Open | As 11.1.2 |
| 11.1.5 | Business limits enforced | Met | The server recomputes totals; money writes are idempotent |
| 11.1.6 | No time-of-check races | Met | Row locks, idempotency keys, append-only records |
| 11.1.7–8 | Unusual activity noticed and alerted | Open | With Sentry (0c) |

## V12 Files and resources

| # | Requirement | Mark | Where |
| --- | --- | --- | --- |
| 12.1.1 | No large files | Met | Photos and imports at most 5 MB (`photos.py`, `import_file.py`) |
| 12.1.2 | Compressed files checked | Met | Excel imports at most 60 MB unpacked |
| 12.1.3 | Space per user limited | Open | Low risk at one shop |
| 12.2.1 | File contents checked | Met | Photos decoded by Pillow; imports parsed row by row |
| 12.3.1 | The file's own name never used as a path | Met | Stored under generated names |
| 12.3.4 | No reflected file download | Met | File names set by the server |
| 12.3.5–6 | File metadata and contents never run | Met | Re-encoded; EXIF dropped |
| 12.4.1 | Uploads outside the app's files | Partly | `/media` apart from the app now; R2 with 0c |
| 12.5.1–2 | Only expected file types served, never as a page | Met | WebP and `nosniff` (3A) |
| 12.6.1 | Outbound requests to allowed places only | Met | As 5.2.6 |

## V13 API

Out of scope: SOAP and XML web services (13.3), GraphQL (13.4).

| # | Requirement | Mark | Where |
| --- | --- | --- | --- |
| 13.1.1 | One parser for each format | Met | DRF |
| 13.1.3 | No secrets in API addresses | Met | Session cookie only |
| 13.1.4 | Checked at the address and the record | Met | `HasPerm` and RLS |
| 13.1.5 | Unexpected content types refused | Met | JSON and multipart parsers only |
| 13.2.1 | Only the methods each address needs | Met | DRF views list their methods |
| 13.2.2 | Input checked against a schema | Met | Serializers; the OpenAPI file is checked in CI |
| 13.2.3 | CSRF on cookie-based APIs | Met | As 4.2.2 |
| 13.2.5 | `Content-Type` checked | Met | DRF |

## V14 Configuration

| # | Requirement | Mark | Where |
| --- | --- | --- | --- |
| 14.1.1 | Repeatable builds | Met | Lock files, `--frozen-lockfile`, pinned CI actions |
| 14.1.3–5 | Hardened, automated, checked server set-up | 0c | |
| 14.2.1 | Dependencies up to date, checked | 3A | Dependabot, `pip-audit`, `pnpm audit` (new) |
| 14.2.2 | Unneeded features removed | Met | No Django admin; the mock API and its demo login are left out of the production build (checked in CI) |
| 14.2.3 | Subresource integrity for outside assets | Met | There are none: fonts and the decoder are served by the app |
| 14.2.4 | Packages from trusted registries | Met | PyPI and npm, locked |
| 14.2.5 | A list of components (SBOM) | Open | Low priority |
| 14.3.2 | Debug off in production | Met | `DEBUG = False` in base settings |
| 14.3.3 | Headers do not reveal versions | 0c | Caddy to drop `Server` |
| 14.4.1 | `Content-Type` with charset | Met | DRF |
| 14.4.2 | API answers as attachments | Open | Not done; JSON with `nosniff` cannot render as a page |
| 14.4.3 | Content-Security-Policy | 3A | `infra/caddy/security-headers.caddy`; the built app tested under it (`security.spec.ts`) |
| 14.4.4 | `X-Content-Type-Options: nosniff` | 3A | Same file |
| 14.4.5 | HSTS | 3A | Same file; live with TLS at 0c |
| 14.4.6 | `Referrer-Policy` | 3A | Same file |
| 14.4.7 | Framing forbidden | 3A | `frame-ancestors 'none'` |
| 14.5.1 | Only needed HTTP methods | Met | As 13.2.1 |
| 14.5.2 | `Origin` not trusted for access | Met | CSRF token, not the header |
| 14.5.3 | CORS allow list | Met | No CORS: the app and API share one address |

## Open items

For the owner (rules to decide):

1. **2.1.1 Minimum password length (Q25):** 10 (plan) or 12 (ASVS)?
2. **3.3.2 Absolute session limit (Q26):** sign in again after, say, 24 hours even if in use?
3. **8.3.8 How long personal data is kept (Q27)**, with the tax book rules (Q15).

To build later, in this order of value:

4. **2.1.5 Change password** in Settings, with 2.1.6, 2.1.8, 2.2.3 and 3.3.3.
5. **Secret scanning in CI** (a gitleaks-style check), so a key pasted into code is caught.
6. **8.3.2 Shop data export and deletion on request.**
7. **11.1.2, 11.1.4, 8.1.4 Rate limits** on writes and alerts on unusual activity (with Sentry, 0c).
8. **3.4.4 `__Host-` cookies** and **14.3.3** with 0c.
9. Lower: 2.4.5 pepper, 12.1.3 per-user space, 14.2.5 SBOM, 14.4.2 API attachments, 7.2.2 refusals in the audit log.
