# 0005 — Pin Node 24 LTS and pnpm 12

- **Status:** accepted
- **Date:** 2026-12-02

## Context
The development Mac runs Node 25, which is not an LTS release and no longer bundles Corepack. CI,
Docker images and the server should run a long-term-support release.

## Decision
- `.nvmrc` = `24`; `package.json` `engines.node` = `>=24`; CI uses Node 24.
- pnpm is pinned through `packageManager` in `frontend/package.json`; install it with
  `npm i -g pnpm@<that version>` (Corepack is not available on Node 25+).

## Consequences
Local Node 25 still works (it satisfies `>=24`), but anything that behaves differently is judged
against Node 24, because that is what CI runs.
