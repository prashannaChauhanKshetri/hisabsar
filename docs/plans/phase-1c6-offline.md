# 1C.6: selling with the network cut

**Waiting for the owner's approval.** Step 1C.6 of [Phase 1C](phase-1c-sell.md).

## What works today, and what does not

Once Sell is open, billing, scanning and printing need no network, and bills are sent when it returns.
Two gaps are left:

1. **Opening or reloading the app with no network fails.** The app's files come from the server each
   time, and so does the check of who is logged in. A laptop restarted during an outage cannot sell.
2. **A bill the server refuses only shows as a warning icon.** It is kept on the device, but nobody can
   see which bill it is or why.

## What I propose

| Step | Contents |
| --- | --- |
| A. Opens offline | Keep the app's files on the device (`vite-plugin-pwa`, already the plan's choice in its stack table), and remember who was logged in, so Sell opens with no network. Only Sell: every other page says it needs the internet. |
| B. Bills needing attention | Pressing the sync icon lists the bills not yet on the server: number, time, total, and for a refused one the reason in plain words, with **Try again** and **Print**. Nothing can be deleted there. Logging out is blocked while bills are waiting (Phase 1C plan §5). |
| C. Tests | Playwright: sell with the network cut, reload, sell again, reconnect; each bill reaches the server exactly once; a push sent twice counts once; a refused bill shows in the list. |

## Decisions for the owner

1. **How long may a device sell offline after its last contact with the server?** Proposed: **12
   hours**, the same as the login itself. Longer helps in long outages, but a lost or stolen device
   would also stay usable for longer. Bills already made are kept and sent after the next login.
2. **A bill number the server already has** (two devices set to the same counter by mistake). The
   customer holds paper with that number. Proposed: **give the bill the next free number, keep the old
   one on record, and offer a reprint.** The other choice is to leave it on the device until you decide
   each time.
