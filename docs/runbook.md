# Runbook

What to do when something goes wrong. Each entry says how to recognise the problem, what to do, and
how to check it is fixed. Steps on the production server are marked **(with 0c)**. The server itself,
going live and updates are in [deploy.md](deploy.md). On the server, `docker compose` means
`docker compose -f docker-compose.prod.yml`, run in `~/hisabsar`.

Contents: [1. Restore the database](#1-restore-the-database) ·
[2. Bills stuck on a counter](#2-bills-stuck-on-a-counter) ·
[3. A counter lost its device](#3-a-counter-lost-its-device) ·
[4. Rotate a secret](#4-rotate-a-secret)

---

## 1. Restore the database

**When:** the database is lost or damaged, or a mistake must be undone that reversing entries cannot
fix (a bad migration, a wiped volume). Money mistakes are not restores: they are fixed with
reversing entries, in the app.

**First, the drill.** A backup counts only once it has been restored. `make restore-drill` does it
locally (`scripts/restore-drill.sh`):

1. backs up the local database with `pg_dump -Fc`, as the nightly backup does. It works while the
   database is in use: pg_dump and the count of the original share one snapshot;
2. restores it into a new database, `hisabsar_restore_drill`;
3. checks that the copy has the same rows in every table, the same row-level security (on and
   forced) and policies, the same rights for the app role (the append-only `REVOKE`s included), the
   same default privileges, owners and extensions;
4. uses the copy as the app does: as the app role it sees nothing without a shop, exactly Femina's
   products with Femina set, and may not edit a payment;
5. drops the copy (`KEEP=1 make restore-drill` keeps it; `make restore-drill-clean` drops it).

It fails if anything differs. Checked on 2026-12-09: 49 tables, 25,790 rows, 37 policies, 161 grants
restored the same. A restore with `--no-acl` (a common mistake, which loses the app role's rights)
makes it fail, as it should. Run it monthly (plan §15), and after any change to roles or grants.

**In production (with 0c).** Backups are `pg_dump -Fc` each night, encrypted by restic, kept in
Cloudflare R2 (30 daily, 12 monthly). To restore:

1. Stop writes: put the site in maintenance (`docker compose stop api`). Counters keep
   selling offline; their bills wait on the device and are sent once the API is back.
2. Take an EC2 snapshot of the server's volume as it is, so the restore can itself be undone.
3. List and fetch the backup: `restic snapshots`, then `restic restore <id> --target /tmp/restore`
   (or stream it: `restic dump <id> hisabsar.dump`). `backup/restore-check.sh` does exactly this
   into a scratch database and compares row counts: it is the nightly backup's own drill.
4. Restore into a new database first, never over the live one: `createdb -O hisabsar_owner
   hisabsar_restored`, then `pg_restore -U postgres --exit-on-error -d hisabsar_restored <file>`.
   Restore as the superuser and without `--no-owner` or `--no-acl`, so owners and grants come back.
5. Check it with the drill's comparisons (`scripts/restore-drill.sh` steps 3 and 4, pointed at the
   server's compose file), and look at the latest bill in it.
6. Swap: rename the live database aside (`ALTER DATABASE hisabsar RENAME TO hisabsar_broken`), rename
   the restored one to `hisabsar`, start `api`.
7. Bills sold after the backup and still on the counters arrive on their own. Bills that reached
   the server after the backup and before the failure are lost from the server, but each counter
   still has them printed. Ask the shop for those bills and enter them again.

**Checked when:** the app opens, Home shows today's figures, and the cloud icon on each counter turns
green.

---

## 2. Bills stuck on a counter

**Signs:** the cloud icon in the top bar shows bills waiting, for more than a few minutes, with the
internet working. Or Home's figures are lower than the bills the counter printed.

**Look first:** press the cloud icon. It lists every bill not yet settled and why:

| What it says | What it means | What to do |
| --- | --- | --- |
| Waiting to send | No answer from the server yet. The device keeps trying: after 2 s, 4 s, 8 s … up to every 5 minutes | Check the internet on that device. If it is fine, see "Server" below |
| It was printed as … (a new number) | Two devices used the same counter while offline; the server gave this bill the next free number | Reprint it and give the customer the new bill. Then set each device to its own counter (Settings → This device) |
| Not accepted: … | The server refused it (totals do not match, an item not in this shop, credit without a customer …) | Read the reason. Fix the cause (add the customer again, for example), then *Try again*. The bill is never deleted: it is money that changed hands |

**Server:** if every counter is waiting, the API is down or unreachable. Check `docker compose ps`
and the API's logs, and Sentry **(with 0c)**. Counters keep selling meanwhile.

**Never** clear the browser's data or uninstall the app on a counter with bills waiting: they would
be lost. The app blocks logging out while bills wait. A refused bill does not block it, because it
stays on the device.

**Checked when:** the list says "Every bill is sent", and the bills appear on the Bills page.

---

## 3. A counter lost its device

**When:** a counter's laptop or phone is lost, stolen or broken.

1. **Stop the old device.** On any other device, Settings → Account → **Log out all devices**.
   Every device signed in as that user goes back to the login screen, the old one too, once it next
   reaches the server. If the device may be in someone else's hands, also change that user's password.
2. **Bills that were on it.** If it was online before it was lost, its bills are on the server: check
   the Bills page for that counter's last number. Bills printed while offline and never sent are
   lost with the device. They are on paper with the customer; enter them again from the paper copies
   if the shop has them.
3. **The new device.** Log in, then Settings → **This device**, and choose the same counter. Its bill
   numbers carry on from the server's last number for that counter, never below it.
4. If the old device turns up again, log in on it and let it send what it has before using it. A bill
   that clashes with a number the new device already used is saved under the next free number. The
   device then asks for a reprint ("It was printed as …").

**Checked when:** the new device's first bill has the next number after the counter's last bill on the
Bills page.

---

## 4. Rotate a secret

**When:** a secret may have leaked (a laptop lost, a key pasted somewhere), someone who knew it
leaves, or on a schedule. Secrets live only in the server's `.env` and in the CI's secrets, never in
git.

| Secret | Where | What changing it does |
| --- | --- | --- |
| `DJANGO_SECRET_KEY` | server `.env` | Signs logins. **Every device is logged out**, counters included. Their waiting bills stay on the device and are sent after the next login. Do it after closing time |
| Database passwords (`hisabsar_owner`, `hisabsar_app`) | server `.env`, PostgreSQL | Nothing visible if done in the order below |
| R2 keys (photos, backups) | server `.env`, restic's env, Cloudflare | Photos and the nightly backup stop until the new key is in place |
| Cloudflare Origin certificate | `~/edge/certs` | Valid until 2041. Revoke and re-create in Cloudflare, copy both files, `docker compose restart` in `~/edge` |
| Sentry DSN | server `.env` | Errors are not reported until it is set again |
| A user's password | Settings → Account | Their sessions elsewhere stay until **Log out all devices** |

**Steps (with 0c):**

1. Make the new secret where it is issued (Cloudflare, Sentry), or generate it:
   `python -c "import secrets; print(secrets.token_urlsafe(50))"`.
2. Database password: `ALTER ROLE hisabsar_app PASSWORD '…'` as the superuser, then put it in
   `.env` straight away, as the next step restarts the app.
3. Put the new value in `.env` (and in the CI's secrets if CI uses it), then
   `docker compose up -d api` to restart with it.
4. Revoke the old one where it was issued. For R2, revoke after the next nightly backup has
   succeeded with the new key.
5. Note the date and which secret was changed, never the secret itself.

**Checked when:** the app logs in, a product photo loads, the next nightly backup appears in
`restic snapshots`, and a test error reaches Sentry.
