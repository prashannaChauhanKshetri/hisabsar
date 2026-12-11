# How Hisabsar works

These pages explain each part of Hisabsar: **what it does, how it does it, and why it was built that
way**. Each ends with *Ideas to take away*: the general lesson behind the choice, useful beyond this
project, and *Try it*: how to see it with the sample shop on your machine.

Read them in this order the first time. Each page stands on its own after that.

| # | Page | In one line |
| --- | --- | --- |
| 1 | [Keeping shops apart](tenant-isolation.md) | The shop comes from the web address, and PostgreSQL itself hides other shops' rows. |
| 2 | [Money in whole rupees](money.md) | Integers only, rounding per line, and the server always adds the bill up again. |
| 3 | [Records that are never edited](append-only.md) | Bills, payments and stock are ledgers: a mistake is fixed by a new entry. |
| 4 | [Selling with no internet](offline-selling.md) | The counter saves each bill on the device first and sends it later, safely. |
| 5 | [Bill numbers](bill-numbers.md) | `FEM-R1-8384-000125`: made on the device, never reused, reset every Shrawan. |
| 6 | [Returns and exchanges](returns-and-exchanges.md) | A return is its own record; an exchange is a bill paid partly with returned items. |
| 7 | [Day close](day-close.md) | What the drawer should hold, counted note by note, with a reason for any difference. |
| 8 | [Home: the owner's figures](home.md) | Sales, profit, what sells and what does not, counted the way the drawer counts. |
| 9 | [Stock: corrections and counts](stock.md) | What is on hand, why it changed, and how a shelf count sets the books right. |
| 10 | [Scanning barcodes](scanning.md) | A scanner is a keyboard that presses Enter; the camera reads tags on the device, offline. |
| 11 | [The life of a kurtha](life-of-a-kurtha.md) | Every way a piece comes into stock and goes out, and the one ledger that records it. |
| 12 | [Suppliers and purchases](purchases.md) | A supplier's bill into stock at the latest cost, what is owed, paying it, and cancelling a mistake. |
| 13 | [Customers and credit](credit.md) | A bill paid on credit, the customer's ledger, overdue without per-bill bookkeeping, and paying back at the counter, offline too. |
| 14 | [Reports](reports.md) | Six reports for a chosen period, counted as the drawer counts, to Excel or A4. |
| 15 | [Cash book and expenses](cash-book.md) | Every counter-day in a row, where the cash went, and the shop's expenses by what for. |
| 16 | [Security](security.md) | Headers the browser enforces, leaked passwords refused, logging out everywhere, and the ASVS checklist. |
| 17 | [Performance](performance.md) | JavaScript per screen, Lighthouse on a phone, and queries that do not grow with the data. |
| 18 | [Nepali, digits and BS dates](nepali.md) | What follows the language, digits and calendar settings, what stays as typed, and the tests that check every screen. |
| 19 | [Recovery](recovery.md) | The restore drill that proves a backup restores the same shop, and the tests that failed only on a busy machine. |
| 20 | [The 8 golden rules](golden-rules.md) | Undo, the + and − keys, Recent, the scan beep, WhatsApp after a sale, typing a bill's number to cancel it, and lists that remember their filters. |
| 21 | [The online catalog](online-catalog.md) | The kurthas the owner chooses, on a public page rendered by the server: sizes in stock, Ask on WhatsApp, and why no cost or count can leak. |
| 22 | [Hosting](hosting.md) | How a request travels from a phone to the database, why Hisabsar has its own stack on ChhapaKhata's server, real visitor addresses, photos in R2, and backups that are restored to be trusted. |

## The shape of the system in one picture

```text
 Counter (browser)                         Server (Django + PostgreSQL)
 ┌────────────────────────────┐            ┌────────────────────────────────────────┐
 │ Sell screen                │  push      │ views.py     HTTP in and out only      │
 │   ↓ saves first            │ ─────────▶ │ services.py  every write, in one       │
 │ IndexedDB: catalog, outbox │            │              transaction (atomic)      │
 │   ↑ pulls every minute     │ ◀───────── │ selectors.py every read                │
 └────────────────────────────┘  pull      │ PostgreSQL   row-level security per    │
 Back office (Home, Stock, Bills…)         │              shop, append-only ledgers │
   asks the server directly   ◀──────────▶ └────────────────────────────────────────┘
```

Three rules hold everywhere, and most pages come back to them:

1. **The server decides.** The device may compute a total to print it, but the server computes it
   again and refuses a bill that does not add up. Never trust what arrives over the network.
2. **Nothing with money or stock is edited or deleted.** It is corrected by a new record. The history
   is the truth; totals are a convenience kept in step with it.
3. **Every write can be sent twice.** Networks drop answers. Each write carries an ID made on the
   device (`clientUuid`); the second copy finds the first and changes nothing.

## Where else to look

- `docs/diagrams/`: ER, class, data flow, use case, activity, sequence and state diagrams.
- `docs/adr/`: decisions with their reasons (ADR = architecture decision record).
- `docs/plans/`: what each milestone set out to build and what was built ("As built").
- `docs/backend/README.md` and `docs/frontend/`: the developer guides.
