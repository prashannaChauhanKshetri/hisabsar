#!/usr/bin/env bash
# Restore drill (Phase 3D): a backup counts only once it has been restored. This takes a backup of
# the local database the way the nightly backup will (pg_dump, custom format), restores it into a
# new database, and checks that the copy is the same shop, not just the same rows:
#   1. every table has the same number of rows;
#   2. row-level security is on and forced on the same tables, with the same policies;
#   3. the app role has the same rights (the append-only REVOKEs included), and new tables will too
#      (default privileges); the same owners and extensions;
#   4. as the app role, the copy shows nothing without a shop, and one shop's rows with it.
# Then it drops the copy. KEEP=1 keeps it to look at. Runbook: docs/runbook.md, "Restore".
#
# Usage: make restore-drill   (needs make db-up; reads only from the hisabsar database)

set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE=(docker compose -f infra/docker-compose.dev.yml)
SOURCE=hisabsar
COPY=hisabsar_restore_drill
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# psql inside the database container as the superuser (it sees every shop's rows: RLS does not
# apply to superusers). -At: bare values, one row per line.
sql() { "${COMPOSE[@]}" exec -T -e PGOPTIONS='-c client_min_messages=warning' db psql -U postgres -v ON_ERROR_STOP=1 -qAt "$@"; }
step() { printf '\n== %s\n' "$1"; }

# One line per fact; the two databases must give the same lines.
cat >"$WORK/facts.sql" <<'SQL'
SELECT 'rows ' || table_name || ' ' ||
       (xpath('/row/n/text()',
              query_to_xml(format('SELECT count(*) AS n FROM public.%I', table_name), false, true, '')))[1]::text
  FROM information_schema.tables
 WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
 ORDER BY table_name;
SELECT 'rls ' || c.relname || ' enabled=' || c.relrowsecurity || ' forced=' || c.relforcerowsecurity
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'public' AND c.relkind = 'r'
 ORDER BY c.relname;
SELECT 'policy ' || tablename || ' ' || policyname || ' ' || cmd || ' ' || roles::text || ' ' ||
       coalesce(qual, '-') || ' ' || coalesce(with_check, '-')
  FROM pg_policies WHERE schemaname = 'public'
 ORDER BY tablename, policyname;
SELECT 'grant ' || c.relname || ' ' || a.privilege_type
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN LATERAL aclexplode(c.relacl) a
 WHERE n.nspname = 'public' AND a.grantee = 'hisabsar_app'::regrole
 ORDER BY c.relname, a.privilege_type;
SELECT 'owner ' || c.relname || ' ' || pg_get_userbyid(c.relowner)
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'public' AND c.relkind IN ('r', 'S', 'v')
 ORDER BY c.relname;
SELECT 'default-privileges ' || pg_get_userbyid(defaclrole) || ' ' || defaclobjtype::text || ' ' ||
       defaclacl::text
  FROM pg_default_acl
 ORDER BY 1;
SELECT 'extension ' || extname FROM pg_extension ORDER BY extname;
SQL

step "1. Back up $SOURCE (pg_dump, custom format)"
# The database may be in use while it is backed up (as the nightly backup will be). So one snapshot
# is shared: a session opens it, pg_dump backs up exactly that snapshot, and the same session reads
# the original's facts in it. Rows written meanwhile are in neither, so the comparison is exact.
mkfifo "$WORK/session"
"${COMPOSE[@]}" exec -T -e PGOPTIONS='-c client_min_messages=warning' db \
  psql -U postgres -d "$SOURCE" -v ON_ERROR_STOP=1 -qAt <"$WORK/session" >"$WORK/held.txt" &
held=$!
exec 3>"$WORK/session"
echo "BEGIN ISOLATION LEVEL REPEATABLE READ; SELECT pg_export_snapshot();" >&3
snapshot=""
for _ in $(seq 1 100); do
  snapshot=$(head -n 1 "$WORK/held.txt")
  [ -n "$snapshot" ] && break
  sleep 0.1
done
[ -n "$snapshot" ] || { echo "FAIL: could not open a snapshot"; exit 1; }
"${COMPOSE[@]}" exec -T db pg_dump -U postgres -Fc --snapshot="$snapshot" -d "$SOURCE" \
  >"$WORK/backup.dump"
cat "$WORK/facts.sql" >&3
echo "COMMIT;" >&3
exec 3>&-
wait "$held"
tail -n +2 "$WORK/held.txt" >"$WORK/original.txt" # without the snapshot's name
echo "backup: $(du -h "$WORK/backup.dump" | cut -f1), snapshot $snapshot"

step "2. Restore into a new database, $COPY"
sql -d postgres -c "DROP DATABASE IF EXISTS $COPY"
sql -d postgres -c "CREATE DATABASE $COPY OWNER hisabsar_owner"
"${COMPOSE[@]}" exec -T db pg_restore -U postgres --exit-on-error -d "$COPY" <"$WORK/backup.dump"
echo "restored"

step "3. Compare the copy with the original"
sql -d "$COPY" <"$WORK/facts.sql" >"$WORK/copy.txt"

count() { grep -c "^$1 " "$WORK/original.txt" || true; }
rows=$(awk '/^rows /{s+=$3} END{print s+0}' "$WORK/original.txt")
echo "$(count rows) tables, $rows rows; $(count policy) policies; $(count grant) grants to the app role"
if [ "$rows" -eq 0 ] || [ "$(count policy)" -eq 0 ] || [ "$(count grant)" -eq 0 ]; then
  echo "FAIL: the original looks empty, so the drill proves nothing (make migrate seed sample)"
  exit 1
fi
if ! diff -u "$WORK/original.txt" "$WORK/copy.txt"; then
  echo "FAIL: the copy differs from the original (lines above: - original, + copy)"
  exit 1
fi
echo "same rows, row-level security, policies, grants, owners, default privileges and extensions"

step "4. Use the copy as the app does"
shop=$(sql -d "$COPY" -c "SELECT id FROM tenancy_tenant WHERE slug = 'femina'")
if [ -z "$shop" ]; then
  echo "FAIL: no femina shop in the copy (make seed)"
  exit 1
fi
expected=$(sql -d "$COPY" -c "SELECT count(*) FROM catalog_product WHERE tenant_id = '$shop'")
# The app role's own login, as Django uses it: no superuser, no BYPASSRLS, not the owner.
as_app() {
  "${COMPOSE[@]}" exec -T -e PGPASSWORD=hisabsar_app db \
    psql -h localhost -U hisabsar_app -d "$COPY" -v ON_ERROR_STOP=1 -qAt -c "$1"
}
none=$(as_app "SELECT count(*) FROM catalog_product")
mine=$(as_app "BEGIN; SET LOCAL app.tenant_id = '$shop'; SELECT count(*) FROM catalog_product; COMMIT;")
echo "products seen by the app role: without a shop $none, as femina $mine (expected $expected)"
if [ "$none" != "0" ] || [ "$mine" != "$expected" ]; then
  echo "FAIL: row-level security does not hold in the copy"
  exit 1
fi
if as_app "UPDATE sales_payment SET amount_npr = amount_npr WHERE false" 2>/dev/null; then
  echo "FAIL: the app role may edit payments in the copy (append-only lost)"
  exit 1
fi
echo "append-only holds: the app role may not edit payments"

if [ "${KEEP:-0}" = "1" ]; then
  echo
  echo "Kept $COPY. Drop it with: make restore-drill-clean"
else
  sql -d postgres -c "DROP DATABASE $COPY"
fi
printf '\nRestore drill passed.\n'
