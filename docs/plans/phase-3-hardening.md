# Phase 3 — Hardening

Status: **approved 2026-12-09; 3A and 3B built.** Plan §16 Phase 3 (weeks 10–11), §10 (security), §12.5 (golden rules).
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

Answered 2026-12-09 ("approved, start building 3A, no two factor auth"): Q22 and Q23 as proposed;
Q24: **no two-factor sign-in** (ADR 0011 stands, ADR 0016).

| # | Question | I propose |
| --- | --- | --- |
| Q22 | Check new passwords against known leaked passwords? The usual way (Have I Been Pwned) sends the first 5 characters of the password's hash to an outside service; the password itself never leaves. | **Yes**, with a 2-second limit: if the service does not answer, the password is accepted (the offline list of common passwords still applies). |
| Q23 | "Log out all devices": who may use it? | **Each user, for their own sessions**, from Settings. The owner can also log out another user (with the roles, later). Counters stay paired. |
| Q24 | Two-factor sign-in (plan §10.2) | **Still not now** (ADR 0011). The ASVS checklist will mark it as a known gap to close before a second shop joins. **Owner: no two-factor sign-in.** The checklist marks it as the owner's decision. |

### Questions for 3E (answered 2026-12-09: "approved")

| # | Question | Answer (owner) |
| --- | --- | --- |
| Q29 | "Send on WhatsApp" after a sale (plan §12.5 rule 4)? | **Yes, as a link:** it opens WhatsApp on the shop's own device with the bill as text, addressed to the customer. Shown only when the bill names a customer with a mobile number; nothing is sent by itself and no paid service is used. |
| Q30 | The plan's keys say F6 hold, F8 recall; Sell was built with F6 customer, F8 hold (1C). | **Keep the keys as built**; the plan's text follows them. |
| Q31 | Which destructive actions need typed confirmation (rule 5)? | **Cancelling a bill: type its number.** Logging out all devices keeps a plain confirm. |

### 3E work list (from a first pass over the code)

| Rule | Gap | Fix |
| --- | --- | --- |
| 2 | No +/− for quantity, no Ctrl+D | + and − change the last line added (from the empty search box too); Ctrl+D opens the bill discount |
| 2 | No recent products on Sell | A "Recent" chip: the last products sold on this counter |
| 3 | Unknown item: a message only | The message offers "Add a product" to those allowed to |
| 4 | No WhatsApp | Q29 |
| 5 | Cancel a bill: a reason only | Q31 |
| 6 | Removing a cart line cannot be undone | Undo for 5 seconds |
| 8 | Lists forget their filters when left | Bills, Products, Stock, Customers, Suppliers and Purchases keep search and filters until logout |

Then each rule is checked screen by screen, with screenshots, in `docs/golden-rules.md`.

## 4. Done when

Each milestone's contents built and tested; the ASVS checklist, runbook and golden-rules audit
written; the budgets checked in CI; Playwright passing on 7 devices; diagrams updated where code
changed (the audit log's new actions, the logout flow).

## 5. As built

### 3A Security review (2026-12-09)

- **ASVS 4.0.3 level 2 checklist:** `docs/security/asvs-l2.md`. Each applicable requirement, met
  (with the code or test), met in 3A, server set-up (0c), partly, open, the owner's decision, or not
  applicable yet. It ends with the open items, three of them questions for the owner (below).
- **Excel downloads in the audit log:** `report.downloaded` with the file, days, language and who,
  for all eight files (reports and cash book). `reports/services.record_download`, shared by
  `reports/api/files.excel_response`. A refused download records nothing.
- **Log out all devices (Q23):** `POST /auth/logout-everywhere` (any member, for their own
  sessions). `User.session_generation` is mixed into the hash each session carries; raising it ends
  every session at its next request. Audit `logout.everywhere`. Settings → Account has the button
  and a dialog saying what it does and leaves alone. If the server does not hear it, the device
  stays logged in and says so.
- **Leaked passwords refused (Q22):** `accounts/passwords.LeakedPasswordValidator` among the
  password rules. Pwned Passwords range API, 5 hash characters sent, 2-second limit, then skipped.
- **Security headers:** `infra/caddy/security-headers.caddy` (CSP, HSTS without preload, nosniff,
  Referrer-Policy, Permissions-Policy, COOP). Caddy imports it at 0c; the Vite preview server reads
  it now (`frontend/security-headers.ts`). `security.spec.ts` opens every screen of the built app
  under it with no refusal, and checks that an injected script does not run while the WebAssembly
  scanner still can.
- **Found during the review and fixed:** API answers carried no `Cache-Control`, so a browser or
  proxy could keep sales and credit (ASVS 8.2.1). Now `no-store` on every `/api/` answer
  (`core/middleware.NoStoreMiddleware`).
- **CI:** `pnpm audit --prod` (any finding fails) and `pnpm audit --audit-level high` (build and
  test tools). Today: none in the shipped packages, 5 moderate in the tools.
- **Tests:** session id renewed at login; log out everywhere (two devices, another person untouched,
  CSRF needed); leaked-password check (refused, passed, service down, only 5 characters sent);
  downloads audited (each of the eight files); no-store.
- **Docs:** ADR 0016; ADR 0011 updated (Q24); `docs/how-it-works/security.md`; diagrams: ER and
  class (`session_generation`, `log_out_everywhere`, `record_download`), sequence 1b (log out all
  devices) and 5 (the audit entry), DFD (downloads into the audit log).
- **Not changed:** the minimum password length (10), the session limit (12 h idle, no absolute
  limit), how long personal data is kept. These are rules for the owner: Q25 to Q27 below.

### Questions from 3A

| # | Question | Today | ASVS asks |
| --- | --- | --- | --- |
| Q25 | Minimum password length | 10 characters (plan §10.2) | 12 |
| Q26 | Sign in again after a fixed time, even while in use? | No: 12 h idle only; a counter used all day stays in | A limit, e.g. 12 or 24 h |
| Q27 | How long to keep customers' personal data (names, phones) | Kept; financial records are append-only | A stated rule; with the IRD rules (Q15) |

### 3B Performance budget (2026-12-09)

- **Measured first** on the built app (first visit, nothing cached, gzipped): Login 233 KB, Home 331,
  Reports 347, Sell 360. The plan's 250 KB was out of reach without replacing React, Mantine or
  Dexie. **Q28, owner:** make the cheap cuts, then cap each first screen at **350 KB** (ADR 0017).
- **Cuts:** only the language in use is downloaded (`app/i18n.ts`; the app waits for it before
  drawing). The camera decoder Sell readies after it is on screen is not counted. After: Login 212,
  Home 320, Reports 326, Sell 338.
- **Size check in CI:** `tests/e2e/performance.spec.ts` (phone project, built app).
- **Lighthouse in CI:** `tests/e2e/lighthouse.spec.ts`, performance at least 90 on Lighthouse's phone
  profile. Login scored first while logged out; Home, Sell and Reports as a counter in use; a fresh
  browser per screen; best of three. Login 100, Home 100, Sell 97, Reports 100. `lighthouse` 13.7.0
  added as a dev tool (audits: still none in shipped packages, 5 moderate in tools).
- **Queries:** `backend/apps/core/tests/test_query_budget.py` calls all 50 GET endpoints, adds more
  of everything, and fails if any needs more queries. It also fails when a GET endpoint is missing
  from its table. Checked by removing a `select_related` on purpose: 10 to 14 queries, failed.
- **Docs:** ADR 0017, `docs/how-it-works/performance.md`.

| # | Question | Answer (owner, 2026-12-09) |
| --- | --- | --- |
| Q28 | The plan's 250 KB for Sell cannot be met with the chosen stack (measured 360) | Cut what is cheap, then hold every first screen to 350 KB in CI; Lighthouse 90 stays |

### 3C Nepali and BS audit (2026-12-09)

- **Strings:** `frontend/src/locales/ne.test.ts` fails on an English word in `ne.ts` and on a string
  copied from `en.ts` untranslated. Kept words, each with its reason: QR, Fonepay, NPR, Excel, Google
  Sheets, file types (CSV, xlsx, UTF, JPG, PNG, WebP, MB, mm), keys (Caps Lock, Enter), the print
  window's own labels (margin, None, scale), example fabrics and the dev-only button. PAN and VAT,
  listed in the plan, are not needed: `ne.ts` already says प्यान and भ्याट.
- **Search for dates formatted by hand:** only Sell's own clock, which now uses `formatTime`. No
  `toLocaleDateString`, no date library, no AD-only date picker.
- **Every screen in Nepali with Nepali digits:** `frontend/tests/e2e/nepali.spec.ts`, 32 screens
  (with a product, a customer and a supplier, and Sell and Cash on a counter) on the phone and the
  laptop, each with a screenshot, reviewed. It fails on English digits in counts, money, times and
  plain numbers, on an English string or a translation key shown, and on an English sentence in a
  hint or a spoken button name. What the shop typed is data; codes are recognised by shape or by
  `translate="no"`; printed layouts are marked `lang="en"` and left out. 64 of 64 pass.
- **Found and fixed:**
  - Printed bills and day papers in Nepali showed translation keys (`bill.item`): since 3B only the
    language in use was loaded. English is now also fetched after the first screen when the app runs
    in Nepali (printing stays offline-ready through the service worker). The budget test, in English,
    is unchanged.
  - Numbers inside sentences ignored the digits setting: an i18next formatter now converts every
    number put into a string; printed pages pass `latinDigits: true`. Fixed numbers typed into strings
    (`7 दिन`, `30 दिनदेखि`) became placeholders.
  - Times: `formatTime(date, { nepaliDigits })`, used by Bills, Cash, the cash book, bills waiting to
    send and the report print.
  - Counts drawn raw (stock on hand, pieces, bills today, filter counts, returns, held bills):
    `useDigits()` in `lib/use-digits.ts`, shared with Home.
  - The password field's show/hide button had Mantine's English label; it is now translated.
  - The dev-only demo button was cut off on the phone in Nepali; shortened.
- **Docs:** `docs/how-it-works/nepali.md`, `docs/frontend/i18n.md`, `docs/frontend/money-and-dates.md`.

### 3D Reliability and recovery (2026-12-09)

- **Tests that failed only under load:**
  - The scanner test now waits until the scan's result shows both the product and the word Scanner
    (up to 30 s), not just the first update.
  - Every check waits up to 10 s, not Playwright's 5. Saves and reports that come back slowly while
    two browsers run at once passed alone and failed in a full run: purchases by supplier, slow
    movers, items by size and the supplier dialog.
  - The customer phone search uses all 8 random digits, so it never meets a customer left over from
    an earlier run.
- **Dark on touch devices:** two new Playwright projects, `tablet-touch-dark` and `phone-dark`, so
  every test runs on 7 devices. Tests ask the device what it is (`isTouch()`, `isPhone()` in
  `tests/e2e/helpers.ts`), not the project's name. The CI e2e job may take 35 minutes (was 25).
- **Found by the dark runs:** inputs, hovers and the selected segment used Mantine's neutral grey
  scale, out of place on the teal dark theme. `app/tokens.ts` now gives Mantine a teal-tinted `dark`
  scale. One step sits above the card surface so the selected segment still shows.
- **Restore drill:** `make restore-drill` (`scripts/restore-drill.sh`).
  - It takes a `pg_dump` and a list of facts from one shared snapshot, so a database in use still
    gives a matching pair.
  - It restores into `hisabsar_restore_drill` and fails on any difference in:
    - rows per table;
    - RLS enabled and forced;
    - policies;
    - grants to `hisabsar_app`;
    - owners, default privileges and extensions.
  - It then logs in as the app role and checks that:
    - no shop set means no rows;
    - one shop set means that shop's rows;
    - a payment cannot be edited.
  - Local run: 49 tables, about 25,900 rows, 37 policies, 161 grants, all matching.
  - A restore made with `--no-acl` (grants lost) fails the drill, as it should.
  - `KEEP=1` keeps the copy; `make restore-drill-clean` drops it.
- **Runbook:** `docs/runbook.md` covers:
  - restore (the drill, plus the server steps marked "with 0c");
  - bills stuck on a counter;
  - a counter that lost its device;
  - rotating each secret.
- **E2E:** the two dark projects passed every test (phone-dark and tablet-touch-dark), and the
  dark-scale fix passed on desktop-dark, phone-dark and tablet-touch-dark. One full run on all 7
  devices was not finished: the Mac slept on battery, and the owner chose to move on to 3E. Run it
  in full, plugged in, before the next release.
- **Docs:** `docs/runbook.md`, `docs/how-it-works/recovery.md`, `docs/frontend/testing.md`.

### 3E 8 golden rules audit (2026-12-09)

- **Audit:** `docs/golden-rules.md`, rule by rule, with what was met, what was fixed and what is left
  (with the reason), and a screenshot for each rule. Learning page: `docs/how-it-works/golden-rules.md`.
- **Fixed:**
  - Rule 1: `/` searches Products too, and Bills and Products show its hint like the other lists.
  - Rule 2:
    - + and − change the line last added (also from the empty search box);
    - Ctrl+D (⌘D) opens the bill discount;
    - hints on the buttons;
    - a Recent chip on Sell (the last 24 products sold on this counter, on the device).
  - Rule 3:
    - a beep after each camera scan (high found, low not);
    - "Add a product" when Sell finds nothing.
  - Rule 4: Send on WhatsApp after a sale (Q29).
  - Rule 5: cancelling a bill needs its number typed (Q31).
  - Rule 6: a removed cart line can be put back for 5 seconds (Undo or Ctrl+Z).
  - Rule 8: Bills, Products, Stock, Customers, Suppliers and Purchases keep their search and
    filters until logout.
- **Left, with reasons:**
  - no favourites (Recent covers it);
  - no reason asked when selling past stock (P8);
  - no manager PIN (Owner only, ADR 0007);
  - a return is one screen with its review on it, not a stepper.
- **Tests:**
  - `tests/e2e/golden-rules.spec.ts`;
  - the cancel test in `bills.spec.ts`;
  - unit tests for the cart (undo, +/−), Recent, the WhatsApp text, typed confirmation and remembered
    filters. Unit tests: 392, up from 383.
- **E2E:** the golden rules, Sell, Bills, Products and the Nepali audit on the desktop, the touch
  tablet and the phone: 83 passed, 0 failed (67 skipped are tests for other devices, such as keys on
  touch). The screenshots were reviewed. One fix came out of the review: on the phone, Send on WhatsApp
  was cut off beside Print bill, so the two now stack below 576 px. The full 7-device run is still to
  do (3D).
