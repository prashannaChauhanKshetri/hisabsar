#!/usr/bin/env bash
# `make phone`: try the app on phones and other laptops on the same Wi-Fi. Starts everything (Docker, database,
# API, app over HTTPS, which browsers require for the camera) and stops it all on Ctrl+C.
set -euo pipefail
cd "$(dirname "$0")/.."
unset VIRTUAL_ENV # uv warns about another project's

ip=$(ipconfig getifaddr "$(route -n get default | awk '/interface:/ {print $2}')")
[ -n "$ip" ] || { echo "Connect this computer to the Wi-Fi first."; exit 1; }

started_docker=no
pids=()
stop() {
  trap - EXIT INT TERM
  echo "Stopping…"
  [ ${#pids[@]} -eq 0 ] || { kill "${pids[@]}"; wait; } 2>/dev/null || true
  make db-down >/dev/null 2>&1 || true
  [ "$started_docker" = no ] || docker desktop stop >/dev/null 2>&1 || true
}
trap stop EXIT
trap 'exit 0' INT TERM

if ! docker info >/dev/null 2>&1; then
  echo "Starting Docker…"
  started_docker=yes
  docker desktop start >/dev/null
fi
echo "Starting the database…"
make db-up migrate seed >/dev/null

# The shop's own address: femina.192-168-1-32.sslip.io points at this computer (sslip.io is a public
# name service; the name only says which IP to use). The bare IP works too and opens Femina.
name="${ip//./-}.sslip.io"

# A certificate made on this computer for these addresses; each device warns about it once.
cert=".certs/$name"
if [ ! -f "$cert.pem" ]; then
  mkdir -p .certs
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj "/CN=Hisabsar on $ip" \
    -addext "subjectAltName=IP:$ip,DNS:*.$name,DNS:$name" -addext "extendedKeyUsage=serverAuth" \
    -keyout "$cert.key" -out "$cert.pem" 2>/dev/null
fi

echo "Building the app…"
pnpm --dir frontend build >/dev/null 2>&1 || { echo "The app could not be built. Run: make build"; exit 1; }

(cd backend && exec .venv/bin/python manage.py runserver 8000 --noreload) >/dev/null 2>&1 &
pids+=($!)
(cd frontend && PHONE_CERT="../$cert" exec node_modules/.bin/vite preview --config vite.phone.config.ts) >/dev/null &
pids+=($!)
until curl -skf "https://$ip:5174/api/v1/shop/brand" >/dev/null; do
  for pid in "${pids[@]}"; do kill -0 "$pid" || { echo "A server could not start (port 8000 or 5174 in use?)."; exit 1; }; done
  sleep 1
done

cat <<MSG

  On any phone, tablet or laptop on this Wi-Fi, open:

      https://femina.$name:5174

  (If that name does not open, the router blocks it: use https://$ip:5174, also Femina.)
  The browser warns once: choose Advanced, then Proceed (iPhone, Safari: Show Details, then visit).
  Log in:  owner@femina.test  /  femina-demo-2083

  Anyone on this Wi-Fi can open it while it runs. Press Ctrl+C to stop everything.

MSG
wait
