#!/usr/bin/env bash
# On the Mac: build the release's images for the server (x86) and send them there with the infra
# files. Images are never built on the server (CLAUDE.md). Usage:
#   infra/scripts/ship.sh v0.5.0 ubuntu@SERVER        (key from ~/.ssh/config)
set -euo pipefail
TAG=${1:?usage: ship.sh TAG user@server}
HOST=${2:?usage: ship.sh TAG user@server}
cd "$(git rev-parse --show-toplevel)"

# Production runs release tags only, built from exactly what the tag points at.
[ -z "$(git status --porcelain)" ] || { echo "Commit or stash your changes first."; exit 1; }
[ "$(git describe --tags --exact-match 2>/dev/null)" = "$TAG" ] || { echo "HEAD is not tag $TAG."; exit 1; }

for app in api web; do
  docker buildx build --platform linux/amd64 -f "infra/$app.Dockerfile" -t "hisabsar-$app:$TAG" --load .
done
echo "Sending images to $HOST…"
docker save "hisabsar-api:$TAG" "hisabsar-web:$TAG" | gzip | ssh "$HOST" 'gunzip | docker load'

ssh "$HOST" 'mkdir -p ~/hisabsar ~/edge'
rsync -a infra/docker-compose.prod.yml infra/env.example infra/postgres infra/backup infra/scripts "$HOST:hisabsar/"
rsync -a infra/edge/docker-compose.yml infra/edge/Caddyfile infra/edge/env.example "$HOST:edge/"
echo "Done. On the server: cd ~/hisabsar, set TAG=$TAG in .env, then follow docs/runbook.md (Update)."
