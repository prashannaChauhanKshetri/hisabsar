# Hosting: how a request reaches Hisabsar

Hisabsar runs on the same small server in Mumbai as ChhapaKhata. This page follows one request from
a phone in Nepalgunj to the database and back, and explains each choice on the way. The commands are
in [deploy.md](../deploy.md); the decision is [ADR 0019](../adr/0019-one-server-shared-with-chhapakhata.md).

## The path of one request

```
phone ── Cloudflare ── edge Caddy ── hisabsar web ── Django API ── PostgreSQL
          (Kathmandu    (the server,   (Caddy)        (Gunicorn)    (row-level
           or Delhi)     ports 443)                                  security)
```

1. **Cloudflare.**
   - The phone asks for `femina.hisabsar.com`.
   - DNS points every `*.hisabsar.com` name at Cloudflare, which answers from a data centre near
     Nepal.
   - App files, photos and catalog pages it has seen before come straight from there. Bills,
     stock and Credit always go on to the server, because only the server knows the answer.
2. **The edge Caddy** is the only program on the server listening on ports 80 and 443.
   - It shows Cloudflare its certificate (a Cloudflare Origin certificate, valid until 2041).
   - It looks at the name asked for: `*.hisabsar.com` goes to Hisabsar, `chhapakhata.tech` to
     ChhapaKhata.
   - The two apps never see each other's traffic.
3. **Hisabsar's web container** decides by path:

   | Path | Where it goes |
   | --- | --- |
   | `/api/*`, `/shop` | Django |
   | `/media/*` | The photo store, Cloudflare R2 |
   | Anything else | The app's files |
   | `hisabsar.com` (no shop name) | The landing page |

4. **Django** gets the shop from the name (`femina`), checks the session, and runs the query with
   row-level security set to that shop.

## Why three separate stacks on one server

ChhapaKhata already serves a shop every day. Hisabsar gets its **own** database and containers, so:
- a Hisabsar update or migration cannot touch ChhapaKhata's data;
- either app can be restarted, or rolled back, alone;
- the only shared piece is the edge Caddy. It's tiny, and it changes rarely.

The cost is one extra PostgreSQL, about 40–100 MB with a small cache, on a 2 GB server where both
apps together use about 0.9 GB at rest. If that ever gets tight, the server is resized to 4 GB in
five minutes, and its address stays the same.

## Who is the visitor? (and why it matters)

The login lockout (5 wrong passwords), the audit log and the catalog's rate limit all need the
visitor's real address. Behind Cloudflare and two Caddy servers, Django would otherwise see only
the container in front of it, and one bad actor would lock everyone out. So each hop trusts only
the hop before it:
- the edge believes Cloudflare's `CF-Connecting-IP` only when the request comes from Cloudflare's
  published address ranges;
- Hisabsar's Caddy believes the edge's `X-Real-IP` only from the private Docker network;
- Django copies that address into `REMOTE_ADDR` (`RealIpMiddleware`).

Someone who sends a fake header directly gets nothing: their own address is used instead.

## Photos: in R2, but at the shop's own address

Photos are stored in Cloudflare R2, which costs nothing to download from and is not on the server's
disk. The app still links to them as `/media/…` on the shop's own address, and the web container
fetches them from R2. This keeps two things working with no change:
- **the offline photo cache:** the installed app keeps every photo it has seen under `/media/`, so
  the Sell tiles show pictures with no network;
- **the security policy:** the page may only load images from its own address.

Every upload gets a new name, so Cloudflare can keep a copy for a year without it ever going out of
date.

## Images are built on the Mac, not on the server

Building the app needs far more memory than running it. A build on the server could push the live
shops into swap, or get them killed. `infra/scripts/ship.sh`:
1. builds both images for the server's processor;
2. refuses unless the code is exactly a release tag;
3. sends the images over SSH.

When GitHub Actions is unblocked, CI takes over the building.

## Backups you can actually restore

Every night at 02:00 Nepal time:
1. `pg_dump` writes the whole database;
2. restic encrypts it and stores it in R2, keeping 30 daily and 12 monthly copies.

restic keeps a copy only if the dump finished without an error, so a failed night can never replace
a good copy with a broken one.

A backup counts only once it has been restored. `backup/restore-check.sh`:
1. restores the latest copy into a scratch database;
2. compares the shops, products and bills with the live database;
3. removes the scratch database.

The restore must keep owners and grants (no `--no-owner`): without them, the app role could not
read its own tables.

## What it costs

| Item | Monthly cost |
| --- | --- |
| Server | Already paid for ChhapaKhata |
| Cloudflare | Free plan |
| R2 | Free up to 10 GB, with no download fees |
| Domain | About USD 10 a year |
