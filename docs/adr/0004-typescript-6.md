# 0004 — Use TypeScript 6.0, not 7.0

- **Status:** accepted
- **Date:** 2026-12-02

## Context
TypeScript 7.0 (the native compiler) is `latest` on npm. `typescript-eslint` 8.74 declares
`typescript >=4.8.4 <6.1.0`, so type-aware lint rules (which catch floating promises, unsafe `any`
flows, etc.) would not run on 7.0.

## Decision
Pin `typescript` 6.0.3. Revisit when `typescript-eslint` supports 7.x.

## Consequences
Type-aware linting works. Type checking is slower than with TS 7, which does not matter at this size.
