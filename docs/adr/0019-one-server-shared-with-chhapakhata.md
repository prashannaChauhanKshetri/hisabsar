# 0019 — Hisabsar shares ChhapaKhata's server, as a separate stack behind one edge Caddy

- **Status:** accepted
- **Date:** 2026-12-11
- **Decided by:** project owner (Phase 0c, `docs/plans/phase-0c-hosting.md`)

## Context
Plan §15 assumed a new 2 GB Lightsail server running both apps with one shared PostgreSQL.
ChhapaKhata, though, is already live on an EC2 t3.small in Mumbai: 1.86 GB of RAM and 1 GB of swap,
with its four containers using about 285 MB (`docker stats`, 2026-12-11). The owner wants one server
for both apps, at the lowest cost.

Only one program can listen on ports 80 and 443. ChhapaKhata's database holds a live shop's money
and must not be put at risk to make room.

## Decision
- **One server, the existing EC2.** Moving to Graviton (t4g) or another provider is a later and
  separate change, made with a snapshot.
- **Three Compose projects:**
  - `edge`: the only one with ports 80/443;
  - `hisabsar`: its own PostgreSQL 16, the API, and a web container;
  - `chhapakhata`: unchanged, except that its web container joins the `edge` network instead of
    publishing ports.

  Deploying or restarting one app never touches the other's containers or database.
- **TLS:**
  - hisabsar.com and `*.hisabsar.com` use a **Cloudflare Origin certificate** (15 years), behind the
    Cloudflare proxy with SSL mode Full (strict). This means no Cloudflare API token on the server
    and no custom Caddy build.
  - chhapakhata.tech is also proxied (it already was), so it gets its own Origin certificate. The
    server never asks Let's Encrypt for anything, and the switch has no certificate to wait for.
  - Both domains are proxied, so the security group can allow 80/443 only from Cloudflare.
- **Visitor addresses:**
  - The edge trusts `CF-Connecting-IP` only from Cloudflare's address ranges, and passes the result
    on as `X-Real-IP`.
  - The inner Caddy servers trust that header only from the private Docker network.
  - Django copies it into `REMOTE_ADDR` (`RealIpMiddleware`, production only), so the login lockout,
    the audit log and the `/shop` rate limit see the real visitor.
- **Photos in R2, under the shop's own address.** Files are stored in the `hisabsar-media` bucket,
  but their links stay `/media/<name>` on `{shop}.hisabsar.com`. The web container fetches them from
  the bucket's public domain, and Cloudflare caches them for a year (every upload has a new name).
  The PWA's offline photo cache and the CSP (`img-src 'self'`) stay as they are.
- **Images are built off the server:** on the Mac (`infra/scripts/ship.sh`, which needs a clean
  release tag) until GitHub Actions is unblocked, then in CI. They go to the server with
  `docker save | docker load`, so there is no registry and no token on the server.
- **Backups:** each night the host's cron runs `pg_dump -Fc`, then restic, to the R2 bucket
  `hisabasar-backups`. It keeps 30 daily and 12 monthly copies. restic's `--stdin-from-command`
  keeps a copy only if the dump succeeded.

## Consequences
- **About 200 MB more RAM at rest** (limits: db 300 MB, api 400 MB, two Caddy servers at 64 MB each),
  so steady state is about 0.9 GB of 1.86 GB. A second PostgreSQL costs about 40–100 MB more than
  one shared server would. Peaks, such as ChhapaKhata building images on the server, are the risk:
  swap goes to 2 GB, and the server moves to a t3.medium (4 GB) if memory stays tight.
- ChhapaKhata needs a two-file change (`Caddyfile.edge`, `docker-compose.edge.yml`) and about one
  to two minutes of downtime at cut-over. Rolling back takes one command.
- **One server is one point of failure for both shops.** Mitigations:
  - an EC2 snapshot before every deploy;
  - nightly off-site backups;
  - for Hisabsar, the counters keep selling offline during an outage.
- Origin certificates only work behind Cloudflare's proxy: hisabsar.com cannot be switched to "DNS
  only" without a new certificate.
- **Not yet:** Sentry, an uptime monitor, CI deploys, a staging copy and WAL archiving (plan §15).
