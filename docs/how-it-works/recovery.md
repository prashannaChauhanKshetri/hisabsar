# Recovery: backups that are tested, and tests that can be trusted

Phase 3D made two kinds of safety net reliable. A backup is only as good as the last time it was
restored, and a test is only useful if a failure means a real problem. This page explains both.
The step-by-step procedures are in `docs/runbook.md`.

## 1. The restore drill

`make restore-drill` (`scripts/restore-drill.sh`) backs up the local database, restores it into a new
one, and checks the copy. It runs in about 5 seconds and leaves nothing behind.

**Why restore, not just back up.** Backups fail silently: a wrong option, a missing role, a file
that is cut short. You find out on the day you need it. The only proof a backup works is restoring
it and looking.

**Why rows are not enough.** Hisabsar's safety lives in the database itself, not only in its data:

- **Row-level security** keeps each shop to its own rows (`docs/how-it-works/tenant-isolation.md`).
  A restore that loses a policy, or the `FORCE` that makes it apply to the table's owner, opens every
  shop's data to every other.
- **The app role's rights** make money records append-only: the app may add a payment but never edit
  or delete one (`append-only.md`). A restore with `--no-acl` loses these rights silently.
- **Default privileges** decide the rights of tables made by future migrations.

So the drill compares, line by line, the original and the copy: rows per table, RLS flags,
policies, every grant to the app role, default privileges, owners and extensions. Then it logs in as
the app role and checks the rules hold: no shop set gives no rows, Femina set gives Femina's rows, and
editing a payment is refused.

**A database in use.** The nightly backup runs while counters may still send bills, and the first
version of the drill failed while tests were writing: the original had a few more rows than the
backup. PostgreSQL can share one *snapshot* (the database as it stood at one moment) between
sessions. The drill opens one, `pg_dump --snapshot` backs up exactly that, and the original is counted
in it too. Rows written meanwhile are in neither, so the comparison is exact on a busy database.

**Testing the test.** The drill was run once with `pg_restore --no-acl`, on purpose. It failed and
listed every lost grant. A check that has never failed may not be checking anything.

## 2. Tests that fail only when the machine is busy

Before 3D, a full run on every device failed 6 tests out of about 320, and each passed when run alone.
The causes:

- **Waiting 5 seconds was not enough.** The tests use the real API. With two browsers on seven
  devices hitting one local server, and a local database that grows with every run (thousands of test
  products and customers), a save or a report sometimes took longer. Playwright gave up while the
  app was still answering. Assertions now wait up to 10 seconds.
- **The scanner test relied on speed.** The app tells a scanner from a person by speed: a scanner
  types a key every few milliseconds, a person every hundred or more (`hardware/scanner.ts`). On a
  busy machine Playwright's simulated keys came slower than 35 ms, and the app rightly said "Typed".
  The test now retries until one try is both found and fast enough.
- **A search that was not unique.** The customer test searched by 6 random digits of a phone
  number. After thousands of runs, another test customer's phone held the same 6 digits. It now
  searches by all 8 random digits.

**Dark mode on touch devices.** The tablet and phone now also run dark (`tablet-touch-dark`,
`phone-dark`): 7 devices in all. Tests ask the device what it is (`isTouch()`, `isPhone()`), not its
name, so the dark twins needed no change to any test.

## Insights

- **A flaky test is a bug report with no address.** Each failure here had a real cause: a timing
  assumption, test data that was not unique, or a test that tied itself to a name instead of a
  property. Retrying until green would have hidden all three.
- **Test data accumulates.** A shared local database is not a fresh one. Make test data unique
  (random codes, all of them used in the search), and never assume a list holds only what this
  test made.
- **Practise the recovery before you need it.** The runbook's production steps are written now and
  marked "with 0c". They become a tested procedure only when the server exists and the drill runs
  there too.
