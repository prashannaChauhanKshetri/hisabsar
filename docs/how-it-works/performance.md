# Performance: what is measured, and the limits CI holds

A shop's phone may be a few years old, on a slow 4G connection. Phase 3B measured what Hisabsar
costs such a phone, cut what was easy to cut, and put limits in CI so it cannot quietly get worse.
Three measures, three tests.

## 1. JavaScript per first screen: at most 350 KB gzipped

**What.** Every script a screen asks for, from opening the address until the network is quiet,
counted as it travels (gzipped, as Caddy sends it). Login, Home, Sell and Reports, each in a new
browser with nothing cached: a first visit. `tests/e2e/performance.spec.ts`.

**Why it matters.** Before a screen can be used, the phone downloads its JavaScript and then runs
it. On a slow phone, running it costs as much as downloading it.

| Screen | Before 3B | After | Limit |
| --- | --- | --- | --- |
| Login | 233 KB | 212 KB | 350 KB |
| Home | 331 KB | 320 KB | 350 KB |
| Reports | 347 KB | 326 KB | 350 KB |
| Sell | 360 KB | 338 KB | 350 KB |

**The two cuts.**
- **Only the language in use is downloaded.** English and Nepali are about 20 KB each and a person
  reads one. The app now waits for that one file before it draws (`app/i18n.ts`). The other comes
  when chosen in Settings, from the device if the service worker already has it, so switching works
  offline.
- **The camera decoder is not counted.** Sell starts readying it after the screen is up, so scanning
  works with no network. It does not delay the screen.

**Why 350 and not the plan's 250 (ADR 0017).** Most of what remains is the foundation: React,
Mantine, Dexie (the device's database, which offline selling needs), the router, i18next and React
Query. Reaching 250 would mean replacing them. The owner chose a limit that holds the line instead.

**How to look inside a file.** The build writes source maps. Each part of the minified file maps
back to the source it came from, so counting bytes per source shows what a file is made of. That is
how React DOM (202 KB minified), the two languages (103 KB) and Dexie (96 KB) were found.

## 2. Lighthouse performance on a phone: at least 90

**What.** Lighthouse is Google's page audit. Its phone profile simulates a mid-range phone on slow
4G, and scores load speed from 0 to 100 using these measures:
- **FCP:** first paint.
- **LCP:** the largest element shown.
- **TBT:** time the main thread was blocked, unable to respond.
- **CLS:** how much the layout jumped.

`tests/e2e/lighthouse.spec.ts` scores Login, then logs in, opens each screen once (as a counter in
use), and scores Home, Sell and Reports: Login 100, Home 100, Sell 97, Reports 100.

**Getting a steady number took three fixes.**
- **Login is scored first, while logged out.** Once logged in, `/login` goes straight to Home, and
  the first attempt was really scoring Home's cold start (LCP 6.2 s).
- **A fresh browser for each screen.** Whatever one audit left running slowed the next page by about
  330 ms of browser work, before any of our code ran. Sell scored 84 that way and 97 alone.
- **The best of three runs.** A busy machine can make a run slower, never faster, so the best run is
  closest to the page's own cost. The median is printed too.

## 3. Queries per read: the same, however much the shop has

**What.** `backend/apps/core/tests/test_query_budget.py` calls every GET endpoint (50 of them) with a
small shop, then adds more bills, customers on credit, suppliers, purchases, expenses and counts,
and calls them all again. Any endpoint that needs more queries the second time fails the test.

**Why.** The classic slow-down is the *N+1 query*: one query for a list, then one more for each row
(each purchase's supplier, say). It is invisible with ten rows and slow with ten thousand. To check
the test catches it, one `select_related("supplier")` was removed on purpose: purchases went from
10 queries to 14, and the test failed.

**It covers new endpoints by itself.** The test lists every GET route Django knows and compares it
with its own table. A new endpoint fails the test until it is added, and so gets measured.

## Insights

- **Measure first.** The plan guessed 250 KB. The measurement showed where the bytes were, which
  cuts were cheap, and that the rest was the foundation. That made the owner's decision informed.
- **A budget is a ratchet.** The number matters less than the line: crossing it forces a
  conversation instead of a slow drift.
- **Noise has a direction.** Timing on a shared machine only gets worse with interference. "Best of
  N" uses that; "average of N" would blur it.
