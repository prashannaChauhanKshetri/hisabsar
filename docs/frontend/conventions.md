# Conventions

## What

How code is named, commented, tested, committed and reviewed in Hisabsar.

## Why

Hisabsar handles money for real shops, so the rules are written down once and checked by tools where
possible, rather than living in one developer's head.

## How

### Naming

- Components and their files: `PascalCase.tsx` (`MoneyText.tsx`). Hooks: `use-kebab.ts` exporting
  `useCamel`. Helpers: `kebab-case.ts`.
- Money variables end in `Npr` (`totalNpr`) and are always integers of whole rupees (ADR 0009). A name
  without `Npr` that holds money is a bug.
- Dates crossing an API boundary are ISO 8601 UTC strings. In code they are `Date` or a typed BS date
  object, never a formatted string.
- Business words come from `docs/glossary.md`: `bill` (not invoice/receipt), `credit` (उधारो in Nepali), `register`.

### Comments

Comments explain **why**, not what. The code already says what it does.

- **Write a comment** for: a business rule ("bill numbers reset on Shrawan 1"), a non-obvious constraint
  ("white on orange is 2.9:1, so text is dark ink"), a workaround with its reason and exit condition, a
  unit (`// NPR`, `// basis points`), or a security boundary ("tenant comes from the host only").
- **Link the source of the rule:** plan section (`plan §8.2`), ADR number, or an external spec.
- **Don't** narrate the code (`// increment i`), leave commented-out code, or write TODOs without an
  owner and a reason.
- Every exported function in `lib/` gets a one-line doc comment saying what it returns and its units.

### TypeScript

- `strict` plus `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. No `any`; use `unknown` and
  narrow it with Zod at boundaries.
- Prefer union types over enums. Prefer `readonly` arrays for data that should not change.

### Tests

- Every `lib/` function has unit tests that include its edge cases (zero, negative, year boundaries).
- Every component in `components/ui` has a test and a story (light, dark, touch).
- Every screen has a Playwright test and screenshots (see `testing.md`).

### Git

- One branch per change: `feat/…`, `fix/…`, `chore/…`, `test/…`, `docs/…`, `ci/…`.
- Conventional commit subjects (`feat: add BS/AD calendar display setting`). The body says what changed
  for the user or developer and why, in plain words.
- Diffs under about 400 lines, excluding lock files and generated code.
- Before a commit: `make check` (lint, typecheck, tests). UI changes: `make e2e` and look at the
  screenshots.
- Commits are authored by the repository owner. Only the owner pushes.

## Questions

**When is a comment too much?** When deleting it loses nothing. If a reviewer would ask "why is this
here?", the answer belongs in a comment. If they would ask "what does this do?", rename or simplify
first.

**Where do I write down a bigger decision?** In a new ADR (`docs/adr/0000-template.md`), linked from
the code comment.
