# Phase 3 — Hardening

Status: **waiting for approval.** Plan §16 Phase 3 (weeks 10–11), §10 (security), §12.5 (golden rules).
Phase 2 is built (2A to 2F). As asked, everything is built before going online, so the server parts of
this phase (Caddy headers live, the restore drill against R2) are written and tested locally now and
run for real with 0c.

## 1. Already done (no new work)

| Plan §16 item | Where |
| --- | --- |
| Sync conflict tests: network cut mid-push, duplicate pushes, two registers offline, 8 h offline | 1F (`offline.spec.ts`, `test_push.py`) |
| Nepali UI, BS dates, Nepali digits option | every screen since Phase 1; Excel in Nepali (2E) |
| Query counts | a query-count test on every list and report endpoint |
| Playwright on laptop, tablet and phone | 5 devices; dark on the desktop only |
| Session idle timeout 12 h, lockout after 5 failures, pip-audit, Dependabot | settings, axes, CI |

## 2. Milestones (one branch each)

| # | Milestone | Contents |
| --- | --- | --- |
| 3A | **Security review** | An ASVS L2 checklist (`docs/security/asvs-l2.md`): each control, where it is met, or the fix. Fixes already seen: **Excel downloads go to the audit log** (plan §10.2 lists exports; they are not logged now); **log out all devices** (Q23); `pnpm audit` in CI beside pip-audit; the **security headers** (HSTS, strict CSP, nosniff, Referrer-Policy, frame-ancestors) written as the Caddy snippet for 0c and sent by the local preview server, with a Playwright run of the built app under that CSP so nothing it needs is blocked; session id rotated on login (a test). Q22 decides the breached-password check. |
| 3B | **Performance budget** | Measure first, then hold the line in CI: the first screen's JavaScript at most **250 KB gzipped** (each screen loaded only when opened, if it is not already); Lighthouse on a phone profile **≥ 90** for Login, Home, Sell and Reports against the built app; a backend test that fails if an API view has no query-count test. |
| 3C | **Nepali and BS audit** | Every screen in Nepali with Nepali digits, on the phone and the laptop, screenshots reviewed; a test that fails on an English string left in `ne.ts` (with a short list of words kept as they are: QR, PAN, VAT, NPR, Excel); a search for dates shown without the BS formatter. Fix what is found. |
| 3D | **Reliability and recovery** | Fix the e2e tests that fail only in a full run under load (all pass when run alone): the hardware scan timing, and waits in the exchange, purchases by supplier, slow movers and buy-more-of-a-design tests (the 2026-12-09 full run: 316 passed, 6 such failures). Add phone and tablet **dark** Playwright projects (plan: "both themes"). A **restore drill** as `make restore-drill`: `pg_dump` of the local database, restore into a scratch one, then check row counts per table, RLS policies and the app role's grants match. A **runbook** (`docs/runbook.md`): restore, a stuck outbox, a counter that lost its device, rotating secrets; server steps marked "with 0c". |
| 3E | **8 golden rules audit** | Plan §12.5, rule by rule: where each is met on each screen, with a screenshot, and the gaps fixed (`docs/golden-rules.md`). |

Order: 3A → 3B → 3C → 3D → 3E. Each ends with lint, typecheck, tests, e2e on every device, and the
plan's "As built".

## 3. Questions for the owner

| # | Question | I propose |
| --- | --- | --- |
| Q22 | Check new passwords against known leaked passwords? The usual way (Have I Been Pwned) sends the first 5 characters of the password's hash to an outside service; the password itself never leaves. | **Yes**, with a 2-second limit: if the service does not answer, the password is accepted (the offline list of common passwords still applies). |
| Q23 | "Log out all devices": who may use it? | **Each user, for their own sessions**, from Settings. The owner can also log out another user (with the roles, later). Counters stay paired. |
| Q24 | Two-factor sign-in (plan §10.2) | **Still not now** (ADR 0011). The ASVS checklist will mark it as a known gap to close before a second shop joins. |

## 4. Done when

Each milestone's contents built and tested; the ASVS checklist, runbook and golden-rules audit
written; the budgets checked in CI; Playwright passing on 7 devices; diagrams updated where code
changed (the audit log's new actions, the logout flow).
