#!/usr/bin/env bash
# Nightly, from cron (docs/deploy.md §1.9): the Hisabsar database, encrypted by restic, to Cloudflare R2.
# Keeps 30 daily and 12 monthly copies. Settings and passwords: ~/hisabsar/backup.env (chmod 600).
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./backup.env; set +a

# --stdin-from-command: restic keeps the copy only if pg_dump finished without an error.
restic backup --tag nightly --stdin-filename hisabsar.dump --stdin-from-command -- \
  docker compose -f docker-compose.prod.yml exec -T db pg_dump -U postgres -Fc hisabsar
restic forget --tag nightly --keep-daily 30 --keep-monthly 12 --prune
echo "$(date -Is) backup ok"
