# Diagrams

Mermaid diagrams, written as text in Markdown. Mermaid is free and open source (MIT): GitHub,
GitLab and VS Code's Markdown preview draw them with no account and no paid tool. Each file says
**what it shows** and **why it matters**.

**Pictures, offline.** `make diagrams` checks that every diagram parses and draws each one to an
SVG in [`svg/`](svg/), using the free `mermaid` library in Playwright's Chromium on this machine.
Open an SVG in any browser to view, zoom or print it (for slides: open it, then save or print as
PDF). The file names follow the Markdown: `er-06-1f-built-phase-2d-customers-and-credit.svg` is the
sixth diagram in `er.md`. Run it again after changing a diagram; a diagram that does not parse
stops the run with its file and heading. Parts marked **built** match the code today. Parts marked **planned** come from
`docs/HISABSAR_PLAN.md` (§7 schema, §8 flows) and are updated when built, so no diagram claims more
than the code does.

| File | Diagram type | Shows |
| --- | --- | --- |
| [`er.md`](er.md) | Entity–relationship | Tables, keys and cardinalities (1–1, 1–N, N–1, N–M); which tables are per shop (row-level security) |
| [`class.md`](class.md) | UML class | Django models, managers, services, selectors and permissions |
| [`dfd.md`](dfd.md) | Data flow (level 0, level 1, level 2 for credit) | Who sends what data where: counter, owner, server, storage |
| [`use-cases.md`](use-cases.md) | Use case | What the Owner does today, the roles to come, and the permission code behind each use case |
| [`activity.md`](activity.md) | UML activity | Login, checkout, return/exchange, day close, import, stock, buying, credit, offline sync |
| [`sequence.md`](sequence.md) | UML sequence | Login request through every layer; offline sale and sync; bill numbering; credit sold offline and paid back |
| [`state.md`](state.md) | UML state | Bill, cash day, stock count, purchase, supplier payment, customer payment, a customer added offline, what a customer owes |
| [`architecture.md`](architecture.md) | Component and deployment | Frontend and backend modules; containers on the server |
