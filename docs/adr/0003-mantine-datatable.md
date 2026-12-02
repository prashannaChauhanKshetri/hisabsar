# 0003 — Use mantine-datatable instead of mantine-react-table

- **Status:** accepted
- **Date:** 2026-12-02

## Context
The plan names mantine-react-table v2. On 2026-12-02 its latest stable is 1.3.4, v2 has been at
`2.0.0-beta.9` since February 2025, and its peer dependency is `@mantine/core ^7.9`. It cannot run on
Mantine 9 (0002). `mantine-datatable` 9.8.x declares `@mantine/core >=9`, `react >=19`, is actively
released, and is already used in ChhapaKhata.

## Decision
Our `components/ui/DataTable` wraps `mantine-datatable`. Features use only our wrapper.

## Consequences
- Virtual rows and Excel export are not built in; the wrapper adds them when Phase 1 tables need them
  (`@tanstack/react-virtual` for very long lists, server-side `/reports/{name}:export` for Excel).
- Because features only see our wrapper, swapping the library later touches one folder.
- Tables are not used in Phase 0; the dependency is added in Phase 1.
