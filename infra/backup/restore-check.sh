#!/usr/bin/env bash
# The restore drill (docs/runbook.md): the latest backup into a scratch database, row counts compared
# with the live one, then the scratch database is removed. Restored as the superuser and without
# --no-owner/--no-acl, as a real restore must be (docs/runbook.md §1). The live database is never
# touched.
#   ./backup/restore-check.sh            (latest)    ./backup/restore-check.sh SNAPSHOT_ID
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./backup.env; set +a
SNAPSHOT=${1:-latest}
db() { docker compose -f docker-compose.prod.yml exec -T db "$@"; }

db dropdb -U postgres --if-exists restore_check
db createdb -U postgres restore_check
restic dump "$SNAPSHOT" hisabsar.dump | db pg_restore -U postgres -d restore_check --exit-on-error

count() {
  db psql -U postgres -d "$1" -tAc "SET row_security = off; SELECT
    (SELECT count(*) FROM tenancy_tenant) || ' shops, ' ||
    (SELECT count(*) FROM catalog_product) || ' products, ' ||
    (SELECT count(*) FROM sales_sale) || ' bills'"
}
echo "live:     $(count hisabsar)"
echo "restored: $(count restore_check)"
db dropdb -U postgres restore_check
echo "Counts can differ only by what was added since that backup."
