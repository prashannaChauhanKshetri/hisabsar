# Hisabsar — one entry point for every routine task.
# Targets are thin wrappers: the real commands live in frontend/package.json and backend/pyproject.toml,
# so CI and developers run exactly the same thing.

FE := pnpm --dir frontend
BE := cd backend && uv run
COMPOSE_DEV := docker compose -f infra/docker-compose.dev.yml
# Migrations and tests connect as the owner role; the running app uses the restricted app role.
OWNER_DB := postgres://hisabsar_owner:hisabsar_owner@localhost:5433/hisabsar

.PHONY: help install dev test lint format typecheck e2e client storybook build check diagrams \
	db-up db-down db-reset restore-drill restore-drill-clean backend-install backend-dev migrate backend-test backend-lint \
	backend-typecheck backend-check seed sample schema dev-mock phone

help: ## List targets
	@grep -E '^[a-z0-9-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-18s %s\n", $$1, $$2}'

# ---------------------------------------------------------------- frontend

install: ## Install frontend dependencies from the lock file
	$(FE) install --frozen-lockfile

dev: ## App against the real API (run make backend-dev too) — http://femina.localhost:5173
	$(FE) dev

dev-mock: ## App against the mock API (MSW, login only): no backend needed
	$(FE) dev:mock

phone: ## Try the app on a real phone on the same Wi-Fi, camera included (Ctrl+C stops everything)
	@./scripts/phone.sh

test: ## Unit and component tests (Vitest)
	$(FE) test

lint: ## ESLint + Prettier check
	$(FE) lint
	$(FE) format:check

diagrams: ## Check every Mermaid diagram in docs/diagrams and draw each to docs/diagrams/svg (offline)
	cd frontend && node scripts/render-diagrams.mjs

format: ## Rewrite files with Prettier (frontend) and Ruff (backend)
	$(FE) format
	$(BE) ruff format .

typecheck: ## tsc --noEmit over app, tests and config
	$(FE) typecheck

e2e: ## Playwright against the real API on 7 devices (needs make db-up migrate seed)
	cd backend && DATABASE_URL=$(OWNER_DB) uv run python manage.py axes_reset >/dev/null
	$(FE) e2e

schema: ## Export the API schema from Django to frontend/openapi.yaml (then run make client)
	cd backend && DJANGO_SETTINGS_MODULE=config.settings.test uv run python manage.py spectacular \
		--validate --fail-on-warn --file ../frontend/openapi.yaml

client: ## Regenerate src/api from frontend/openapi.yaml (Orval)
	$(FE) client

storybook: ## Component workbench on http://localhost:6006
	$(FE) storybook

build: ## Production build of the SPA
	$(FE) build

check: lint typecheck test backend-check ## Everything CI runs before e2e (frontend + backend)

# ---------------------------------------------------------------- database (Docker)

db-up: ## Start local PostgreSQL 16 on port 5433 (opens Docker if needed) and wait until it is ready
	@docker info >/dev/null 2>&1 || docker desktop start
	$(COMPOSE_DEV) up -d --wait db

db-down: ## Stop local PostgreSQL (data kept)
	$(COMPOSE_DEV) down

db-reset: ## Delete local data and start fresh (re-runs infra/postgres/init)
	$(COMPOSE_DEV) down -v
	$(COMPOSE_DEV) up -d --wait db

restore-drill: ## Back up the local database, restore it into a copy, and check rows, RLS and grants match (KEEP=1 keeps the copy)
	./scripts/restore-drill.sh

restore-drill-clean: ## Drop the copy a KEEP=1 restore drill left
	$(COMPOSE_DEV) exec -T db psql -U postgres -c "DROP DATABASE IF EXISTS hisabsar_restore_drill"

# ---------------------------------------------------------------- backend

backend-install: ## Install backend dependencies from uv.lock
	cd backend && uv sync --frozen

backend-dev: ## Django dev server on http://localhost:8000 (runs as the restricted app role)
	$(BE) python manage.py runserver 8000

migrate: ## Apply migrations as the owner role
	cd backend && DATABASE_URL=$(OWNER_DB) uv run python manage.py migrate

seed: ## Create/update the Femina demo shop and owner (owner@femina.test / femina-demo-2083)
	cd backend && DATABASE_URL=$(OWNER_DB) uv run python manage.py seed_demo

sample: seed ## Fill the demo shop with kurthas, stock, three weeks of bills and days, a correction, a count, suppliers and purchases (local only)
	cd backend && DATABASE_URL=$(OWNER_DB) uv run python manage.py seed_sample

backend-test: ## pytest (needs make db-up)
	cd backend && DATABASE_URL=$(OWNER_DB) uv run pytest

backend-lint: ## Ruff lint + format check
	$(BE) ruff check .
	$(BE) ruff format --check .

backend-typecheck: ## mypy --strict with the Django and DRF plugins
	$(BE) mypy .

backend-check: backend-lint backend-typecheck backend-test ## Everything for the backend
