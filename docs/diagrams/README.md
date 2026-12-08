# Diagrams

Mermaid diagrams that GitHub renders directly. Each file says **what it shows** and **why it
matters**. Parts marked **built** match the code today. Parts marked **planned** come from
`docs/HISABSAR_PLAN.md` (§7 schema, §8 flows) and are updated when built, so no diagram claims more
than the code does.

| File | Diagram type | Shows |
| --- | --- | --- |
| [`er.md`](er.md) | Entity–relationship | Tables, keys and cardinalities (1–1, 1–N, N–1, N–M); which tables are per shop (row-level security) |
| [`class.md`](class.md) | UML class | Django models, managers, services, selectors and permissions |
| [`dfd.md`](dfd.md) | Data flow (level 0 and level 1) | Who sends what data where: counter, owner, server, storage |
| [`use-cases.md`](use-cases.md) | Use case | What each role can do: Owner now, other roles planned |
| [`activity.md`](activity.md) | UML activity | Login, checkout, return/exchange, day close, offline sync |
| [`sequence.md`](sequence.md) | UML sequence | Login request through every layer; offline sale and sync; bill numbering |
| [`state.md`](state.md) | UML state | Bill, cash day, stock count, purchase, supplier payment |
| [`architecture.md`](architecture.md) | Component and deployment | Frontend and backend modules; containers on the server |
