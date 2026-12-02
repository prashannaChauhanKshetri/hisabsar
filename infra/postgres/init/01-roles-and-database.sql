-- Two roles, so the application can never bypass row-level security (plan §6, ADR in Phase 0b):
--   hisabsar_owner  owns the database and tables; runs migrations. Table owners bypass RLS unless
--                   FORCE ROW LEVEL SECURITY is set, which our migration helper always sets.
--   hisabsar_app    what Django uses at runtime: no superuser, no BYPASSRLS, not a table owner.
-- Dev-only passwords. Production roles and passwords are created in Phase 0c from the server's .env.

CREATE ROLE hisabsar_owner LOGIN PASSWORD 'hisabsar_owner' CREATEDB;
CREATE ROLE hisabsar_app LOGIN PASSWORD 'hisabsar_app' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;

-- Lets tests run as the owner and switch to the app role (SET ROLE) to prove RLS holds.
GRANT hisabsar_app TO hisabsar_owner;

CREATE DATABASE hisabsar OWNER hisabsar_owner;

\connect hisabsar

-- Extensions from plan §4: case-insensitive emails and slugs; trigram search on product names.
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- The app role may read and write rows in tables the owner creates later (migrations), but never
-- change the schema. Append-only tables additionally lose UPDATE/DELETE in their own migrations.
GRANT USAGE ON SCHEMA public TO hisabsar_app;
ALTER DEFAULT PRIVILEGES FOR ROLE hisabsar_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hisabsar_app;
ALTER DEFAULT PRIVILEGES FOR ROLE hisabsar_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO hisabsar_app;
