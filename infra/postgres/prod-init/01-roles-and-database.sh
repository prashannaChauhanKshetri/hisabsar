#!/bin/sh
# Production database setup (Phase 0c). Runs once, when the db container starts with an empty
# volume. The same two roles as development (infra/postgres/init), with passwords from the server's
# .env instead of the dev ones:
#   hisabsar_owner  owns the tables, runs migrations and create_shop
#   hisabsar_app    what the API uses: no superuser, no BYPASSRLS, not a table owner
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v owner_pw="$HISABSAR_OWNER_PASSWORD" -v app_pw="$HISABSAR_APP_PASSWORD" <<'SQL'
CREATE ROLE hisabsar_owner LOGIN PASSWORD :'owner_pw';
CREATE ROLE hisabsar_app LOGIN PASSWORD :'app_pw' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
CREATE DATABASE hisabsar OWNER hisabsar_owner;
REVOKE ALL ON DATABASE hisabsar FROM PUBLIC;
GRANT CONNECT ON DATABASE hisabsar TO hisabsar_app;
\connect hisabsar
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
SQL
