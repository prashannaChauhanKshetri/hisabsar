# Hisabsar — one entry point for every routine task.
# Frontend targets exist now; backend targets (schema, seed, backup, restore) arrive in Phase 0b.
# Every target is a thin wrapper: the real commands live in frontend/package.json so CI and
# developers run exactly the same thing.

FE := pnpm --dir frontend

.PHONY: help install dev test lint format typecheck e2e e2e-update client storybook build check

help: ## List targets
	@grep -E '^[a-z-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-12s %s\n", $$1, $$2}'

install: ## Install frontend dependencies from the lock file
	$(FE) install --frozen-lockfile

dev: ## Vite dev server with the mock API (open http://femina.localhost:5173)
	$(FE) dev

test: ## Unit and component tests (Vitest)
	$(FE) test

lint: ## ESLint + Prettier check
	$(FE) lint
	$(FE) format:check

format: ## Rewrite files with Prettier
	$(FE) format

typecheck: ## tsc --noEmit over app, tests and config
	$(FE) typecheck

e2e: ## Playwright: desktop, laptop, tablet (touch), phone; light + dark
	$(FE) e2e

client: ## Regenerate src/api and mock handlers from frontend/openapi.yaml (Orval)
	$(FE) client

storybook: ## Component workbench on http://localhost:6006
	$(FE) storybook

build: ## Production build of the SPA
	$(FE) build

check: lint typecheck test ## Everything CI runs before e2e
