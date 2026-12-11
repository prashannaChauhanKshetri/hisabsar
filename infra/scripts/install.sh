#!/usr/bin/env bash
# On the server, once: makes ~/hisabsar/.env with fresh secrets (never the same as anywhere else).
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -f .env ]; then echo ".env already exists; nothing changed."; exit 0; fi
umask 077
secret() { openssl rand -hex 32; }
sed -e "s|^DJANGO_SECRET_KEY=.*|DJANGO_SECRET_KEY=$(secret)|" \
    -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(secret)|" \
    -e "s|^HISABSAR_OWNER_PASSWORD=.*|HISABSAR_OWNER_PASSWORD=$(secret)|" \
    -e "s|^HISABSAR_APP_PASSWORD=.*|HISABSAR_APP_PASSWORD=$(secret)|" \
    env.example > .env
echo "Made .env (only you can read it). Now fill in TAG and the R2 keys: nano .env"
