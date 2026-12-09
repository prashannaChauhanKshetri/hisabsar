# 1F: hardware test and hardening

**Approved 2026-12-07** (answers to H1 and H2 below). Milestone 1F of [Phase 1](phase-1.md), the last one before the pilot week (which
needs the server, Phase 0c). Plan §12.7.12 (hardware test) and §16 (sync conflict tests).

## What is already done

- Selling, scanning and printing with no network; opening Sell with no network; bills sent once when the
  network returns; a refused bill listed with its reason; logging out blocked while bills wait (1C.6).
- On the server: a push sent twice, or a retry racing the first push, saves the bill once; a number another
  device already used becomes the next free one (`test_push.py`).
- A test label, on the Labels page (1B).

## What 1F adds

### A. Hardware test (Settings → Hardware test)

One page to check the counter's devices before the shop opens, and after changing one. Nothing on it is
saved or numbered.

| Test | What the owner does | What Hisabsar shows |
| --- | --- | --- |
| **Scan** | Scans a price tag with the camera, or (later) the USB scanner into the box. | The code read, and the product, size, colour and price it belongs to in this device's catalog (works offline), or "Not in the catalog". For a scanner: whether it sent Enter at the end, and whether it typed fast enough to be a scanner (not a person typing). |
| **Test bill** | Presses Print test bill. | An 80 mm sample with the shop's real header, PAN and footer, a long item name, Nepali text and every total line, marked **TEST, NOT A BILL**. Checks paper width, margins, cutting and Nepali glyphs. |
| **Test label** | Picks a label size, presses Print test label. | The same test label as on Labels, at real size. |

To share them without features importing each other, the label drawing (`Label`, its print sheet and the
presets) and the camera scan dialog move to `components/ui`. These are moves, not rewrites.

### B. Offline hardening tests

| Test | How | Passes when |
| --- | --- | --- |
| **Network cut mid-push** | Playwright lets the push reach the server, then drops the answer. | The device retries; the server says "already saved"; the bill is marked sent and saved once. Same for cash steps and an exchange. |
| **Duplicate pushes** | Two tabs on one device push the same outbox at the same moment. | Every bill is saved once; neither tab shows an error. |
| **Eight hours offline** | The device sells 150 bills (H2) and makes 20 cash steps offline; Playwright's clock moves 8 hours. Then the network returns. | Every bill reaches the server once, in order, numbers unbroken; every cash step once. |
| **Two counters offline** | R1 and R2 sell offline at the same time, then both reconnect. | Each counter's numbers are its own and unbroken; nothing lost. |

### C. Fixes found along the way

- **An exchange where the customer gets money back:** the new bill does not show the difference given back
  (cash or QR). It will print "Given back NPR …" under the payments.
- Anything the tests above find.

### D. Diagrams and the Phase 1 check

- Move what is now built from "planned" to "built": checkout and offline sync (activity), bill numbers
  (sequence), the sale and outbox states, and the counter processes in the DFD (level 1).
- Check Phase 1's exit criteria (plan §1) one by one, and list what is left for the pilot (the server, 0c).

## As built

- **Hardware test:** Settings → Hardware test (`features/hardware`). A scanner is told from typing by
  the time between keys (under 35 ms a key). The test bill uses the shop's VAT setting and prints
  "Test print, not a bill" with no number. Since bills are always English (H1), it has no Nepali text.
  The label drawing and the camera scan dialog moved to `components/ui`.
- **Tests** (`tests/e2e/hardening.spec.ts`):
  - a lost answer, for a bill and for a cash step: the server answers `duplicate` to the retry, and the
    device clears it;
  - two tabs held until both push, then let through together: 3 bills saved once, the rest duplicates,
    no server errors;
  - R1 and R2 offline at once: each counter's numbers are its own and consecutive. The demo seed now
    has a second counter, R2 (demo data only);
  - eight hours: 150 bills and 20 cash steps made offline, then Playwright's clock jumps 8 hours
    with the network still cut; once it returns, every bill is saved once, sent oldest first, with
    consecutive numbers, and the cash steps follow. The bills are made at the test's speed, not spread
    over the 8 hours: the fake clock running during sales made the tests unreliable, and bills dated
    in the future would sit above other runs' bills on the shared test server. It runs on
    desktop-light only: it is about data, not layout.
  - An exchange retried after a lost answer is covered by the backend test (`test_exchange.py`).
- **Sell speed:** a whole sale (find, add, pay, save, new sale) took about 0.6 s in the e2e browser,
  the same at the 1st and the 30th bill waiting offline. Measured once, not asserted in a test.
- **Fixes:** bills always in English; the exchange bill shows the money given back (also on a reprint,
  `givenBack` on the bill detail); items with no size or colour no longer print "(, )". In the e2e
  tests: the bills tests search for their own bill (the test server is shared by every run), and
  the phone sale helper presses the cart bar by its name.

## Phase 1 exit check (plan §1)

| Criterion | Status |
| --- | --- |
| Every flow has backend tests: row-level security, cross-tenant isolation, idempotency, query counts | Met: each app's tests, run by `make check`. |
| Every screen has Playwright tests and screenshots (light, dark, touch, phone) | Met: 5 device projects, screenshots in `tests/e2e/screenshots/`. |
| An "offline for 8 hours" test pushes the outbox with no lost or duplicated bills | Met: `hardening.spec.ts`. |
| Pilot week: Femina bills for a week with no lost or duplicated bills (gate) | **Waiting for the server (Phase 0c):** the deploy comes before the pilot. |

## Decisions by the owner (2026-12-07)

| # | Question | Decision |
| --- | --- | --- |
| H1 | **Printed bills in English or Nepali?** Until now a bill printed in the language the app was shown in, so it changed with whoever was at the counter. | **Always English**: every bill, reprint, return, day summary and test bill prints in English, whatever the app's language. The screens keep following the app's language. |
| H2 | **How many bills on Femina's busiest day?** It sets the size of the eight-hour test. | **150 bills** in 8 hours offline, with 20 cash steps. |

## Not in 1F

- A USB scanner's own settings (it types into the box like a keyboard; nothing to configure in Hisabsar).
- Printing without the browser's print dialog (raw ESC/POS or TSPL), cash drawer kick: later, if a printer
  needs it (P6).
- Performance budget, security review, restore drill: Phase 3, with the server.
