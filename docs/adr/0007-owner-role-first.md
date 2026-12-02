# 0007 — Build for the Owner role first; Cashier and Manager later

- **Status:** accepted
- **Date:** 2026-12-02

## Context
The plan defines five roles (Owner, Manager, Cashier, Stock keeper, Accountant, §10.1). Femina is run by
its owner, who bills at the counter today. Building every role's limits, PIN overrides and hidden
screens at once slows down the first usable version.

## Decision
- Phase 0 and the first Phase 1 screens are built and tested **as Owner only**: the owner sees every
  module, and 2FA is required at login (plan §10.2).
- The permission model is still in place from day one: the session carries a list of permission codes
  (`sales.create`, `reports.view`, …) and the UI checks **permissions, never role names**.
  The Owner simply holds all of them.
- Cashier and Manager arrive later by adding their permission sets and the manager PIN override; no UI
  code that checks `role === 'owner'` is ever written.

## Consequences
- Fast path to a working product for Femina's owner.
- Adding roles later is data plus tests, not a rewrite.
- Until then, no screen is tested for "hidden when you lack permission"; that test suite arrives with
  the Cashier role.
