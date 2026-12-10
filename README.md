# Hisabsar (हिसाबसार)

A point-of-sale and shop-accounts app for small shops in Nepal: counter billing that keeps working
offline, stock, customer credit, day close and owner reports, in English and Nepali with
Bikram Sambat dates.

First shop: **Femina**, a women's clothing shop in Nepalgunj.

> Status: Phases 1–4 built, running locally; hosting on AWS Lightsail (Phase 0c) is next.

## What works

- **Counter:** billing that keeps working offline, barcode scanning, discounts, cash, QR or credit,
  hold and recall, returns and exchanges, cancelling with the bill's number, bills on WhatsApp.
- **Goods:** products with sizes and colours, import from a file, price tags, stock counts and
  corrections, purchases and supplier payments.
- **Money:** customer credit and statements, cash book and expenses, day close, Home and six
  reports with Excel downloads.
- **Online catalog:** the owner chooses which kurthas are shown; customers open
  `<shop>.hisabsar.com/shop` and ask on WhatsApp. Locally: http://femina.localhost:5173/shop (turn
  it on under Online catalog first).
- English and Nepali, BS dates, light and dark, touch mode, phones.

## Run it

Needs Node 24 LTS or newer, pnpm (see [ADR 0005](docs/adr/0005-node-24-lts-pnpm.md)), Docker Desktop
(running) and [uv](https://docs.astral.sh/uv/).

```bash
git clone https://github.com/prashannaChauhanKshetri/hisabsar.git && cd hisabsar
npm i -g pnpm@12.25.1          # once per machine
make install && make backend-install   # dependencies from the lock files
make db-up && make migrate && make seed # database (Docker), tables, demo shop
make backend-dev                        # terminal 1: Django API on :8000
make dev                                # terminal 2: open http://femina.localhost:5173
```

No backend at hand? `make dev-mock` runs the app against the mock API (login only).

Sign in with the demo owner: press **Fill in the demo owner (dev only)**, then **Sign in**. Or type `owner@femina.test` / `femina-demo-2083`. (No 2FA for now: ADR 0011.)
Use Chrome or Firefox: Safari does not resolve `*.localhost` subdomains.

### On a real phone

```bash
make phone   # prints the address to open on a phone on the same Wi-Fi; Ctrl+C stops everything
```

It serves the built app over HTTPS, which the camera scanner needs. The certificate is made on this
computer, so the phone warns about it once. While it runs, anyone on the same Wi-Fi can open the demo shop.

### Settings

None are needed for local work. To change one, copy [`.env.example`](.env.example) to `backend/.env`.

## Everyday commands

| Command | Does |
| --- | --- |
| `make db-up` / `make db-down` | Start / stop the database (data kept) |
| `make db-reset` | **Deletes all local data**; then run `make migrate && make seed` |
| `make backend-dev` | Django API on port 8000 |
| `make dev` | The app on port 5173, using that API |
| `make phone` | The whole app for a phone on the same Wi-Fi |
| `make check` | Every check before e2e: lint, types and tests, app and backend (needs `make db-up`) |
| `make e2e` | Playwright on laptop, tablet (touch) and phone, light and dark, with screenshots |
| `make storybook` | Component workbench |
| `make client` | Regenerate the API client from `frontend/openapi.yaml` |

## Where to read next

- [`docs/README.md`](docs/README.md): every document, each answering *what*, *why* and *how*.
- [`docs/HISABSAR_PLAN.md`](docs/HISABSAR_PLAN.md): the full product and build plan.
- [`docs/frontend/architecture.md`](docs/frontend/architecture.md): where code goes and why.

## Ground rules (short version)

- Money is an integer number of whole **rupees (NPR)**, never a float, never paisa.
- Financial records are append-only; mistakes are fixed with reversing entries.
- The shop (tenant) comes only from the subdomain, never from a request body.
- Business rules live in backend services, not in React components.
- Every screen works in light and dark, in touch mode, on phones, in English and Nepali.
