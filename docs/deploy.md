# Deploy: Hisabsar on the server

This covers how Hisabsar runs on the EC2 server it shares with ChhapaKhata (Phase 0c, ADR 0019).
When something goes wrong (restores, stuck bills, rotating a secret), see [runbook.md](runbook.md).
Commands are meant to be copied. Secrets never go in chat, git or screenshots: they are typed into
files on the server, which only the `ubuntu` user can read.

| Folder on the server | What it is | Comes from |
| --- | --- | --- |
| `~/edge` | The Caddy that owns ports 80/443 | `infra/edge/` |
| `~/hisabsar` | Hisabsar: db, api, web, backups | `infra/` |
| `~/chhapakhata/deploy` | ChhapaKhata, as before | its own repository |

---

## 1. Go-live (once, after shop hours)

### 1.1 Before the day

1. **Cloudflare** (hisabsar.com):
   - SSL/TLS mode **Full (strict)**;
   - **Always Use HTTPS** on, minimum TLS 1.2;
   - `img.hisabsar.com` connected to the `hisabsar-media` bucket (R2 → bucket → Settings → Custom
     Domains);
   - both R2 tokens' secrets **rolled**, if they were ever shown anywhere.
   **Cloudflare** (chhapakhata.tech):
   - SSL/TLS → Origin Server → **Create Certificate** for `chhapakhata.tech, *.chhapakhata.tech`
     (RSA, 15 years). Save it with `pbpaste` straight into `~/hisabsar-secrets/chhapakhata.pem` and
     `chhapakhata.key`, never into a chat;
   - SSL/TLS mode **Full (strict)**.
2. **On the Mac:** the release is tagged and pushed (`git tag v0.5.0 && git push origin v0.5.0`).
3. **ChhapaKhata repository:** branch `deploy/behind-edge` merged into `main` and pulled on the
   server (it only adds two files; nothing changes until step 1.5).

### 1.2 Snapshot (the way back)

AWS console → EC2 → Volumes → the server's volume → **Create snapshot**, named
`before-hisabsar-YYYY-MM-DD`. Wait until it says *Completed*.

### 1.2b Updates, a reboot and more swap (on the server, right after the snapshot)

The server reports "System restart required" and pending updates. Doing them now costs ChhapaKhata
one or two minutes, inside the same quiet evening:

```bash
sudo apt-get update && sudo apt-get -y upgrade
swapon --show                   # the swap file's name and size (1 GB today)
sudo swapoff /swapfile && sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile \
  && sudo mkswap /swapfile && sudo swapon /swapfile      # use the name swapon showed
sudo reboot
```

After a minute, reconnect and check that `docker ps` shows ChhapaKhata's four containers "Up".
`free -h` should show 2.0Gi of swap.

### 1.3 Send the release (on the Mac)

```bash
ssh ubuntu@SERVER 'docker network create edge'      # once
infra/scripts/ship.sh v0.5.0 ubuntu@SERVER
scp ~/hisabsar-secrets/origin.pem ~/hisabsar-secrets/origin.key \
    ~/hisabsar-secrets/chhapakhata.pem ~/hisabsar-secrets/chhapakhata.key ubuntu@SERVER:edge/certs/
```

(Create `~/edge/certs` first: `ssh ubuntu@SERVER 'mkdir -p ~/edge/certs && chmod 700 ~/edge/certs'`.)

### 1.4 Start Hisabsar (on the server)

```bash
chmod 600 ~/edge/certs/*
cd ~/hisabsar
./scripts/install.sh            # makes .env with fresh secrets
nano .env                       # TAG=v0.5.0, R2_MEDIA_ACCESS_KEY_ID, R2_MEDIA_SECRET_ACCESS_KEY
docker compose -f docker-compose.prod.yml up -d db
docker compose -f docker-compose.prod.yml run --rm manage migrate
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml ps   # db and api "healthy", web "Up"
```

Shop users still cannot reach it: nothing is on ports 80/443 for Hisabsar yet.

### 1.5 Switch the front door (about 1–2 minutes of downtime for ChhapaKhata)

```bash
cd ~/edge
cp env.example .env && chmod 600 .env
nano .env    # CHHAPAKHATA_ADDRESS = SITE_ADDRESS from ~/chhapakhata/deploy/.env

cd ~/chhapakhata/deploy
nano .env    # CADDYFILE=Caddyfile.edge
docker compose -f docker-compose.yml -f docker-compose.edge.yml up -d web   # frees 80/443
cd ~/edge && docker compose up -d
docker compose logs --tail 30   # no errors
```

Check that `https://chhapakhata.tech` loads, signs in and shows today's orders.

**If ChhapaKhata does not come back, roll back** (about 1 minute):
```bash
cd ~/edge && docker compose down
cd ~/chhapakhata/deploy && nano .env    # CADDYFILE back to Caddyfile.public
docker compose up -d web                # without the edge file: ports 80/443 again
```

From now on, ChhapaKhata's updates need the edge file too. Add
`COMPOSE_FILE=docker-compose.yml:docker-compose.edge.yml` to its `.env`, and its own `update.sh`
keeps working.

### 1.6 DNS (Cloudflare → hisabsar.com → DNS)

| Type | Name | Content | Proxy |
| --- | --- | --- | --- |
| A | `hisabsar.com` | the server's Elastic IP | Proxied (orange) |
| A | `www` | the server's Elastic IP | Proxied |
| A | `*` | the server's Elastic IP | Proxied |

`https://hisabsar.com` shows the landing page within a minute or two.

### 1.7 Femina's login

```bash
cd ~/hisabsar
docker compose -f docker-compose.prod.yml run --rm manage create_shop \
  --slug femina --name "Femina" --owner-email OWNER@EMAIL --owner-name "OWNER NAME" --starter
```

The password is printed **once**. Give it to the owner in person; they change it after signing in.

### 1.8 Smoke test, on the counter computer and a phone

1. `https://femina.hisabsar.com`: sign in.
2. Add a product with a photo, and check that the photo shows.
3. Sell one bill, then cancel it (the number is kept, as always).
4. Online catalog: turn it on, show the product, and open `/shop` on a phone.
5. `https://chhapakhata.tech` still works.

### 1.9 Backups

```bash
sudo apt-get install -y restic && sudo restic self-update   # needs restic 0.17 or newer
cd ~/hisabsar
cp backup/backup.env.example backup.env && chmod 600 backup.env
openssl rand -hex 32            # the RESTIC_PASSWORD: also write it down OFFLINE
nano backup.env                 # the backups token's two keys + RESTIC_PASSWORD
set -a; . ./backup.env; set +a; restic init
./backup/backup.sh              # first backup now
./backup/restore-check.sh       # the drill: restored counts = live counts
crontab -e
```
Add this line to the crontab. The server's clock is UTC, so 20:15 UTC is 02:00 in Nepal:
```
15 20 * * * /home/ubuntu/hisabsar/backup/backup.sh >> /home/ubuntu/hisabsar/backup.log 2>&1
```

### 1.10 After a quiet day

Delete the `before-hisabsar` snapshot once you trust the new setup. In the EC2 security group,
allow 80/443 **only from Cloudflare's addresses** (https://www.cloudflare.com/ips/): both domains
are proxied, so nobody needs to reach the server directly.

---

## 2. Updating Hisabsar to a new release

1. Tag the release on the Mac, then run `infra/scripts/ship.sh vX.Y.Z ubuntu@SERVER`.
2. EC2 snapshot (as in 1.2).
3. On the server:
   ```bash
   cd ~/hisabsar
   nano .env                     # TAG=vX.Y.Z
   docker compose -f docker-compose.prod.yml run --rm manage migrate
   docker compose -f docker-compose.prod.yml up -d
   docker compose -f docker-compose.prod.yml ps
   ```
4. **Rollback:** set `TAG` back to the old version and run `up -d` again. Migrations are always
   backwards-compatible (CLAUDE.md), so the old version runs on the new schema.

Old images take disk space: `docker image prune -a` removes the ones no container uses.

## 3. A new shop

Run `create_shop` as in 1.7, with the new slug. Nothing else changes: the wildcard DNS and
certificate already cover `{shop}.hisabsar.com`.

## 4. Restoring after a disaster

Follow [runbook.md §1](runbook.md#1-restore-the-database). On a **new** server, first follow 1.3
and 1.4 up to `up -d db` (the init script creates the roles), skip `migrate`, and restore into the
empty `hisabsar` database as the superuser, **without** `--no-owner` or `--no-acl`, so the app
role's rights come back:

```bash
cd ~/hisabsar && set -a; . ./backup.env; set +a
restic dump latest hisabsar.dump | docker compose -f docker-compose.prod.yml exec -T db \
  pg_restore -U postgres -d hisabsar --exit-on-error
docker compose -f docker-compose.prod.yml up -d
```

Photos are in R2 and were never on the server, so nothing else needs restoring.

## 5. Looking at it

| Question | Command (in `~/hisabsar`) |
| --- | --- |
| Is everything running? | `docker compose -f docker-compose.prod.yml ps` |
| What went wrong? | `docker compose -f docker-compose.prod.yml logs --tail 100 api` |
| Memory, per container | `docker stats --no-stream` |
| Last backups | `tail backup.log` and `restic snapshots` |
| Disk space | `df -h /` |

**When to move to 4 GB.** If `free -h` shows under 300 MB *available* most of the day, or swap stays
above 1 GB: snapshot, then EC2 → Instance state → Stop → Actions → Instance settings → Change
instance type → **t3.medium** → Start. It takes about five minutes, and the Elastic IP, disk and data
stay as they are.

**ChhapaKhata updates on the shared server.** Its `update.sh` builds images on the server, which is
the biggest memory peak. Run it after shop hours, and watch `free -h` while it builds.
