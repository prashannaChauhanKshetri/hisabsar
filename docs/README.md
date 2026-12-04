# Hisabsar documentation

Every guide here follows the same four headings, so you always know where to look:

- **What** — what this part is and what it is responsible for.
- **Why** — the reason it is built this way (with a link to the ADR when there was a real choice).
- **How** — how it works and how to use or change it, with file paths.
- **Questions** — the questions people actually ask about this code, answered.

## Start here

| File | Answers |
| --- | --- |
| [`../README.md`](../README.md) | What is Hisabsar? How do I run it in 5 commands? |
| [`running.md`](running.md) | How do I run everything, and how do I enter the Python `.venv`? |
| [`HISABSAR_PLAN.md`](HISABSAR_PLAN.md) | What are we building, for whom, and in what order? (the product spec) |
| [`glossary.md`](glossary.md) | What do Bill, Udhaaro, Day close, Register, BS, FY and NPR mean here? |
| [`questions.md`](questions.md) | Which business questions are still open, and who must answer them? |

## Plans and decisions

| File | Answers |
| --- | --- |
| [`plans/phase-0-frontend.md`](plans/phase-0-frontend.md) | What exactly is built in Phase 0a, step by step? |
| [`adr/0000-template.md`](adr/0000-template.md) | How do I record a new decision? |
| [`adr/0001-frontend-first-with-contract-mock.md`](adr/0001-frontend-first-with-contract-mock.md) | Why is there an `openapi.yaml` before the backend exists? |
| [`adr/0002-react-19-mantine-9.md`](adr/0002-react-19-mantine-9.md) | Why React 19 + Mantine 9 when the plan said 18 + 7? |
| [`adr/0003-mantine-datatable.md`](adr/0003-mantine-datatable.md) | Why not mantine-react-table? |
| [`adr/0004-typescript-6.md`](adr/0004-typescript-6.md) | Why not TypeScript 7? |
| [`adr/0005-node-24-lts-pnpm.md`](adr/0005-node-24-lts-pnpm.md) | Which Node and pnpm, and how do I install them? |
| [`adr/0006-orange-contrast-rules.md`](adr/0006-orange-contrast-rules.md) | Why is text on orange always dark, and why is the sidebar's active item a different shade? |
| [`adr/0007-owner-role-first.md`](adr/0007-owner-role-first.md) | Why is only the Owner role built so far, and how do other roles get added? |
| [`adr/0008-bs-and-ad-calendars.md`](adr/0008-bs-and-ad-calendars.md) | How do BS, AD and "both" work, and why is every date computed in Nepal time? |
| [`adr/0009-money-in-whole-rupees.md`](adr/0009-money-in-whole-rupees.md) | Why whole rupees instead of paisa, and how is VAT rounded? |
| [`adr/0010-teal-gold-palette.md`](adr/0010-teal-gold-palette.md) | Where do the teal and gold colours come from, and which shades were adjusted for readability? |
| [`adr/0011-no-2fa-for-now.md`](adr/0011-no-2fa-for-now.md) | Why is login password-only for now, and what protects it? |
| [`adr/0012-logo-in-teal-and-gold.md`](adr/0012-logo-in-teal-and-gold.md) | Why is the logo teal and gold, and what changed from the designer's file? |
| [`plans/phase-0-backend.md`](plans/phase-0-backend.md) | What is built in Phase 0b (Django, RLS, login API, diagrams)? |
| [`plans/design-refresh.md`](plans/design-refresh.md) | How is the reference design applied (palette, shell, settings, checkout)? |

## Backend guide

| File | Answers |
| --- | --- |
| [`backend/README.md`](backend/README.md) | How is the API organised? How are shops kept apart? How do I add a model or an endpoint? |

## Diagrams (for understanding and defending the design)

| File | Answers |
| --- | --- |
| [`diagrams/README.md`](diagrams/README.md) | Which diagrams exist and what each shows (built vs planned) |
| [`diagrams/er.md`](diagrams/er.md) | What tables exist and how they relate (1–1, 1–N, N–M)? |
| [`diagrams/class.md`](diagrams/class.md) | How are models, services and permissions structured? |
| [`diagrams/dfd.md`](diagrams/dfd.md) | How does data flow between counter, server and storage? |
| [`diagrams/use-cases.md`](diagrams/use-cases.md) | Who can do what? |
| [`diagrams/activity.md`](diagrams/activity.md) | What are the steps of login, checkout, return, day close, sync? |
| [`diagrams/sequence.md`](diagrams/sequence.md) | What messages pass between the layers during login and sync? |
| [`diagrams/state.md`](diagrams/state.md) | What states can a bill, shift, stock count or purchase be in? |
| [`diagrams/architecture.md`](diagrams/architecture.md) | How is the code organised, and how is it deployed? |

## Frontend guides

| File | Answers |
| --- | --- |
| [`frontend/architecture.md`](frontend/architecture.md) | Where does code go? What may import what? How does data flow from API to screen? |
| [`frontend/conventions.md`](frontend/conventions.md) | How do I name things, write comments, commit and open a branch? |
| [`frontend/theme-and-tokens.md`](frontend/theme-and-tokens.md) | How do colours, fonts, spacing and dark mode work? Why no raw hex? |
| [`frontend/money-and-dates.md`](frontend/money-and-dates.md) | Why are amounts whole rupees? How are BS and AD dates, Nepal time and fiscal years computed? |
| [`frontend/i18n.md`](frontend/i18n.md) | How do I add a string in English and Nepali? |
| [`frontend/touch-mode-and-responsive.md`](frontend/touch-mode-and-responsive.md) | What changes in touch mode and on phones? |
| [`frontend/routing-and-shell.md`](frontend/routing-and-shell.md) | How are pages, the sidebar, the top bar and shortcuts wired? |
| [`frontend/auth-and-mock-api.md`](frontend/auth-and-mock-api.md) | How does login work today without a backend? What changes when Django arrives? |
| [`frontend/testing.md`](frontend/testing.md) | Which tests exist, how do I run them, and how are screenshots made? |
| [`frontend/bills.md`](frontend/bills.md) | How are old bills found and printed again? |
| [`frontend/products.md`](frontend/products.md) | How do the product list and the size × colour grid work? |
| [`frontend/labels.md`](frontend/labels.md) | How are price tags with barcodes chosen, sized and printed? |
| [`frontend/brand.md`](frontend/brand.md) | Which logo file goes where? What may not be changed? |
| [`frontend/offline.md`](frontend/offline.md) | How does a counter keep selling with no network? Where do bill numbers come from? |
| [`frontend/shop-settings.md`](frontend/shop-settings.md) | How do the shop's details, VAT, bill prefix, logo and this device's counter get set? |
