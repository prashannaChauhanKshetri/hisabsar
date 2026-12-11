# Phase 0c: Hisabsar goes live, on the ChhapaKhata server

Status: **approved and built, not yet deployed** (2026-12-11). See "As built" at the end.

## Goal

Femina can sign in at `https://femina.hisabsar.com` and sell from there. Its catalog is online at
`femina.hisabsar.com/shop`, and the landing page is at `hisabsar.com`. Photos are stored in Cloudflare
R2, and the database is backed up every night. ChhapaKhata keeps running on the same server with only
a short break at cut-over.

## What changes from plan §15, and why

Plan §15 assumed a new Lightsail 2 GB server with one shared Postgres. The owner has decided to use the
**existing ChhapaKhata EC2 server** (t3.small, Mumbai, 1.86 GB RAM and 1 GB swap; `docker stats` on
2026-12-11) instead. In steady state there is room on it, so the safest layout is chosen:

| Decision | Choice | Why |
| --- | --- | --- |
| Server | Existing ChhapaKhata EC2 t3.small (x86) | No new bill; ChhapaKhata's containers use about 285 MB |
| Stacks | **Three separate Compose projects:** `edge`, `hisabsar`, `chhapakhata` (already there) | Deploying or restarting one app never touches the other |
| Front door | A small `edge` Caddy owns ports 80/443 and routes by domain | Only one program can listen on 443 |
| Databases | Hisabsar gets **its own Postgres 16** container; ChhapaKhata's Postgres 17 stays untouched | The live shop's data is not moved; costs about 300 MB, which the server has |
| TLS for `hisabsar.com` | **Cloudflare Origin certificate** (`hisabsar.com`, `*.hisabsar.com`, 15 years), proxied, SSL mode Full (strict) | No Cloudflare API token and no custom Caddy build for the wildcard |
| TLS for `chhapakhata.tech` | Let's Encrypt, automatic, as today | Unchanged for that shop |
| Photos | R2 bucket `hisabsar-media`, public via `img.hisabsar.com`, cached by Cloudflare | R2 has no download fees; the server disk only holds the database |
| Images | Built **on the Mac** for `linux/amd64`, sent with `docker save \| ssh docker load`; GitHub Actions → GHCR once the billing lock is fixed | Never built on the server (CLAUDE.md); does not wait for GitHub billing |

This is recorded as ADR 0019. Plan §15 and the deployment diagram are updated to match.

## Memory budget (1.86 GB total, plus swap grown to 2 GB)

| Part | Limit |
| --- | --- |
| ChhapaKhata, as today (`docker stats`) | about 285 MB |
| edge Caddy | 64 MB |
| hisabsar-web (Caddy: SPA, landing page) | 64 MB |
| hisabsar-api (Gunicorn, 2 workers) | 400 MB |
| hisabsar-db (Postgres 16, `shared_buffers=64MB`) | 300 MB |
| **Hisabsar plus the edge, measured at rest** | **about 200 MB** (limits add up to 0.8 GB) |

Ubuntu and Docker take about 300–400 MB more, so steady state is about 0.9 GB of 1.86 GB. The
risk is a peak, above all ChhapaKhata's `update.sh` building images on the server (swap was already
49% used on 2026-12-11). Hence: swap grows to 2 GB, and resizing to t3.medium (4 GB, stop, change the
type, start; the Elastic IP stays) is the plan if memory stays tight (`docs/deploy.md` §5).

Hisabsar has no background worker yet; it gets one when it needs one.

## Steps (each ends with a check)

**0c.1 Backend ready for production**

- Add `gunicorn` and `django-storages[s3]`.
- Point `prod.py` storage at R2 (bucket, endpoint, keys and `img.hisabsar.com` all from `.env`).
- Add JSON logging to stdout.
- Add a `create_shop` command:
  - it creates the shop, the main outlet, register R1, the Owner role and the owner;
  - with `--starter` it also adds Femina's sizes, colours and three kurtha categories;
  - it **prints a random password once** and stores it nowhere else;
  - it shares that code with `seed_demo`, so the two never drift apart;
  - it refuses to run if the shop already exists.
- Check: a test for `create_shop` (shop, owner and role created, a second run refused), and
  `manage.py check --deploy` is clean with the prod settings.

**0c.2 Images and the Hisabsar stack**

- `infra/api.Dockerfile`: Python 3.13 slim with uv. Runs as a non-root user and starts Gunicorn.
- `infra/web.Dockerfile`: builds the SPA, then a Caddy image serving the SPA at `{shop}.hisabsar.com`
  and `site/` at `hisabsar.com`. It proxies `/api/*` and `/shop*` to the API and imports
  `security-headers.caddy`, with `img.hisabsar.com` added to `img-src`.
- `infra/docker-compose.prod.yml`: `db`, `api` and `web`, with the memory limits above and health
  checks. It has no published ports and joins the shared `edge` network.
- `infra/postgres/prod-init.sh` creates `hisabsar_owner` and `hisabsar_app` with passwords from
  `.env`, never the dev passwords.
- Migrations run as `hisabsar_owner`; the app runs as `hisabsar_app`, so row-level security holds.
- Check: on the Mac, build for amd64, start the prod stack, `/api/v1/ready` answers 200, and
  `create_shop` plus a login and one sale work.

**0c.3 Edge and cut-over**

- `infra/edge/`: a plain `caddy` image with a Caddyfile that routes:
  - `hisabsar.com`, `www` and `*.hisabsar.com` to `hisabsar-web` (Origin certificate, trusting
    Cloudflare's addresses for the visitor's IP);
  - `chhapakhata.tech` to ChhapaKhata's `web` container.
- ChhapaKhata repository, one small change on its own branch:
  - a `docker-compose.edge.yml` override: no published ports, joins `edge`;
  - a `Caddyfile.edge` (port 80 only, trusts the edge for the visitor's IP, so its login lockout
    still sees real addresses).
- Cut-over is after shop hours, with an EBS snapshot first. ChhapaKhata's web container stops
  publishing 80/443 and the edge starts. This means about 1–2 minutes of downtime.
- Rollback: remove the override and run `docker compose up -d web`.
- Check: `chhapakhata.tech` loads, signs in and shows today's orders, and `femina.hisabsar.com` and
  `hisabsar.com` load over HTTPS.

**0c.4 Backups**

- `infra/backup/backup.sh` runs from the host's cron at 02:00 NPT:
  - `pg_dump -Fc` of `hisabsar`, piped into restic, then on to the R2 bucket `hisabasar-backups` (the name as created; kept);
  - keeps 30 daily and 12 monthly copies;
  - writes a line to a log, and failures are easy to see.
- `restore.sh` restores into a scratch database.
- Check: one backup, then a restore drill, then row counts match.

**0c.5 Femina goes live**

- `docs/runbook.md` lists the steps in order:
  1. snapshot;
  2. load the images;
  3. `migrate`;
  4. `up -d`;
  5. run `create_shop --slug femina --starter`;
  6. smoke test (sign in, add a product with a photo, sell a bill, open `/shop`).
- It also covers updating to a new release tag, and restoring.
- Check: the owner signs in on the counter device and the phone, and changes the printed password.

**0c.6 Docs**

- ADR 0019.
- `docs/how-it-works/hosting.md` covers how a request travels, why there are three stacks, and the
  backups.
- Deployment diagram, plan §15 and the README.

## What the owner provides (never in chat or git; typed into `.env` on the server)

1. **Cloudflare Origin certificate:** SSL/TLS → Origin Server → Create certificate, for
   `hisabsar.com, *.hisabsar.com`. Two text blocks, saved as files on the server.
2. **R2:**
   - buckets `hisabsar-media` (public, custom domain `img.hisabsar.com`) and `hisabasar-backups`
     (private);
   - **two** API tokens, one per bucket, Object Read & Write;
   - the account ID.
3. **DNS records in Cloudflare, proxied:** `hisabsar.com`, `www` and `*`, pointing to the server's
   Elastic IP.
4. **Femina's owner:** full name and email (the login).

Generated on the server, by the install script: `DJANGO_SECRET_KEY`, both database passwords and the
restic password. The restic password is also written down offline; without it the backups cannot be
read.

## Not in this phase

- Sentry and an uptime monitor (next, once live).
- GitHub Actions deploys (when the billing lock is fixed).
- A staging copy.
- WAL archiving.
- IRD registration.

## Open questions

1. Is `chhapakhata.tech` proxied in Cloudflare (orange cloud) or DNS only (grey)?
   - If proxied, the security group can allow 80/443 from Cloudflare only.
   - If DNS only, 80/443 stay open to all, which is how they are today.
2. Femina's owner name and email.
3. Should `create_shop --starter` give Femina the same sizes (S–XXL, Free size), colours and three
   kurtha categories as the demo? (Recommended: yes; the owner can edit them.)
4. The output of the instance-type and `docker stats` commands, to confirm x86 and current memory use.

## As built (2026-12-11)

Built and checked on the Mac; **not deployed yet**. Go-live follows `docs/deploy.md` §1.

**Backend**
- `gunicorn` and `django-storages[s3]` added; boto3 is pinned a week back (supply-chain policy).
- `prod.py` sends uploads to R2. `MediaStorage` keeps the links at `/media/<name>` on the shop's
  own address, so the offline photo cache and the CSP are unchanged; the web container fetches
  `/media/*` from `img.hisabsar.com`.
- `RealIpMiddleware` (production only): Django sees the visitor's real address, not the proxy's.
  Without it, the login lockout would lock out everyone at once.
- `create_shop`:
  - prints a random password (like `k7mq-4hxt-9wpz`) once;
  - refuses a reserved or invalid address, an existing shop or an existing email.
- `seed_demo` now uses the same `set_up_shop` service, so the two cannot drift apart.

**Images and stacks**
- `infra/api.Dockerfile` and `infra/web.Dockerfile`, and `infra/docker-compose.prod.yml`
  (`db`, `api`, `web`, plus a `manage` tool that runs as the table owner for `migrate` and
  `create_shop`).
- `infra/edge/`: the edge Caddy.
- ChhapaKhata branch `deploy/behind-edge`: `Caddyfile.edge` and `docker-compose.edge.yml`, with
  ports reset and the edge network joined.

**Scripts**
- `infra/scripts/ship.sh`: build on the Mac from a clean release tag, then send.
- `install.sh`: makes `.env` with fresh secrets.
- `infra/backup/backup.sh` and `restore-check.sh`.

**Checked locally, with the production images and settings:**
- migrations ran on a fresh database created by the production init script;
- `check --deploy` gave three warnings, all already handled by Caddy and Cloudflare (silenced with
  the reason);
- `create_shop` worked;
- through the web container:

  | Address | Result |
  | --- | --- |
  | app, `/api/v1/ready` | 200 |
  | `/shop` (catalog off) | 404 |
  | landing page, and its 404 | as expected |
  | `www` | 301 to `hisabsar.com` |
  | security headers | present |

- a **sign-in through the proxy** worked (CSRF over the forwarded HTTPS), and the audit log recorded
  the visitor's address;
- memory at rest: api about 120 MB, db about 40 MB.

**Not checked until the server:**
- the edge's certificates;
- R2 uploads with real keys;
- the backup to R2 and the restore drill;
- ChhapaKhata behind the edge.

**Changed from the draft**
- The runbook already existed. The new steps are in `docs/deploy.md`, and `docs/runbook.md` was
  updated for the server as built: EC2 snapshots, no worker, the Origin certificate, and restores
  that keep owners and grants.
- chhapakhata.tech turned out to be proxied by Cloudflare in the same account, so it also uses an
  Origin certificate instead of Let's Encrypt.
- `DJANGO_CSRF_TRUSTED_ORIGINS` uses `https://*.hisabsar.com`, so a new shop needs no settings
  change.
