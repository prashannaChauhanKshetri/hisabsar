# Customers and credit (2D)

In Nepalgunj, many regular customers take a kurtha today and pay at the end of the month, or pay
part now and the rest later. Shops have always kept this in a notebook, the उधारो खाता. Hisabsar
keeps it on the bill itself: a bill can be paid by **Credit**, all of it or what is left after a
part paid now, and the customer's account shows what they owe, line by line, like a passbook.

In English the app says **Credit**; in Nepali it says **उधारो**. It never says "credit card": this
is the shop trusting the customer, not a bank.

## The screens

- **Sell:** press **Customer** (F6) to name who the bill is for. Search by name or part of the
  phone, or add a new customer (name and phone) right there, even with no internet. The chip shows
  what they **owe** as this counter knows it. In checkout, choose **Credit**: type what they pay
  now (optional) and whether it is cash or QR; the rest is **On credit**, and the panel says what
  they **will owe after this bill**. The printed bill names the customer and shows the credit.
  Any bill can name a customer, credit or not, so their buying history builds up.
- **Customers** (in the menu): everyone, those who owe most first, each with **Owes NPR …**,
  **Paid ahead NPR …** or **Settled**, and the overdue part in red. Show *All*, *Owes* or *Overdue*;
  search by name or phone.
- **A customer's page:** phone and address, what they owe and what is overdue, the **statement**
  (every credit, return, cancel, payment and reversal, with **Owed after** on each line) and their
  **bills**. **Receive payment** (R), **Reverse** a payment entered wrongly, **Print statement** on
  A4 to hand over.
- **Cash & Day close → Receive credit** (F10): the customer pays at the counter. Cash goes into this
  drawer; QR into today's QR check. Works offline.
- **Bills:** a credit bill shows the customer. Return and Cancel say how much comes off what they
  owe.
- **Home:** the **Credit** card: owed in all, how many customers owe, overdue, received in the
  period, and a link to who is overdue.
- **Settings → Shop details → Customers:** after how many days credit is **overdue** (30 by
  default).

## The account: one ledger per customer

Each customer has a **ledger** (`CustomerLedgerEntry`), and the number on their page is simply its
last line. Every entry has an amount (+ they owe more, − they owe less) and the **balance after**:

| Kind | When | Amount |
| --- | --- | --- |
| `CREDIT` | a bill left (partly) on credit | + the credit part |
| `RETURN` | items back from a credit bill | − what comes off the credit |
| `BILL_CANCELLED` | a credit bill cancelled | − all its credit |
| `PAYMENT` | they pay back | − what they paid |
| `PAYMENT_REVERSED` | a payment entered wrongly | + the same amount again |

Entries are never edited or deleted (the database refuses it, see
[records that are never edited](append-only.md)). The customer row keeps `balance_npr` too, changed
in the same transaction as the entry, under a row lock (`post_to_ledger` in
`backend/apps/parties/services.py`), so the list can sort by it without adding up every ledger.

## The rules

1. **A customer has a name and a phone**, and a phone belongs to one customer in the shop. The
   phone is stored as digits: `+977 985-8021234` becomes `9858021234`. That is how the counter finds
   them, and how a reminder could reach them later.
2. **Credit needs a named customer**, and the right to give it (`sales.credit`). There is **no
   credit limit** (Q10): credit never stops a sale.
3. **A return comes off what they owe first** (Q12). If Sita took two kurthas for NPR 2,000, paid
   NPR 500 and left NPR 1,500 on credit, and brings one back (NPR 1,000), all NPR 1,000 comes off her
   credit and no money changes hands. She now owes NPR 500. Only what is beyond the bill's credit
   (or beyond what she still owes, if she has paid some back) is given back as cash or QR. The return
   slip prints the two apart: *Taken off what is owed* and *Given back*.
4. **Cancelling a credit bill takes all its credit off.** If she had already paid it, she is now
   **paid ahead**, and her next credit uses it up first.
5. **Paying more than is owed is refused** (`more_than_owed`): the counter asks to check the amount.
6. **A wrong payment is reversed, never deleted**, with a reason. While its counter's day is open,
   reversed cash also leaves that day's expected cash; a closed day never changes.
7. **A credit bill cannot be exchanged.** Take the items back (they come off the credit), then sell
   the new ones. The two steps are clear on the statement; an exchange mixed with credit would not be.

## Overdue, without bookkeeping per bill

The owner wants to see who has not paid for a long time. The obvious way is to mark each bill paid
or unpaid, and match every payment to bills. Hisabsar does something simpler, which gives the same
answer when the oldest credit is paid first, as it is in practice:

```text
overdue = what they owe now − credit given in the last N days     (never below 0)
```

If Kamala owes NPR 5,000 and got NPR 2,000 of credit in the last 30 days, then NPR 3,000 of what she
owes is older than 30 days: overdue. If she owes NPR 1,500 and got NPR 2,000 in the last 30 days,
nothing is overdue. `N` is the shop's setting (Q13, 30 by default). It is one query with a
subquery (`_overdue` in `backend/apps/parties/selectors.py`), the same for the list, the filter and
Home.

## At the counter, with no internet

Selling on credit has to work offline like any other bill (see
[selling with no internet](offline-selling.md)):

- **Customers come to the counter** with the catalog pull, each with the balance the server last
  knew. Search on Sell runs on the device (Dexie), so it is instant and works offline.
- **A new customer is made on the device**, with an id it chooses itself, and kept in a small
  outbox. The bill can name them at once. When the counter sends its bills, it sends the new
  customers **in the same request, ahead of the bills**, so the server knows them before any bill
  names them.
- **Two counters, one phone.** If two counters each add the same person offline, the second one's
  id becomes **another name** for the first customer (`CustomerAlias`). Bills naming either id
  reach the same account; the device swaps its copy for the server's.
- **What they owe, as the counter knows it:** the server's figure from the last pull, plus the
  credit on bills made here and not sent yet, less payments received here and not sent yet
  (`owedHere` in `frontend/src/lib/offline/customers.ts`). The server's ledger is the truth.
- **Receiving a payment offline** goes into its own outbox and is sent after the bills and cash
  steps, to `POST /customers/{id}/payments`. Each payment has a `clientUuid`, so sending it twice
  after a lost answer records it once. Day close waits until it is sent.
- **Online, Receive asks the server.** The device's copy of a balance can be a few seconds behind
  a sync (the pull leaves out the last few seconds of changes, which may still be committing). So
  when the network is there, the dialog reads the server's balance and adds this device's unsent
  bills and payments; offline it uses the device's own figure.

## Day close

A customer paying back is money in the drawer that is not a sale. Day close shows it on its own
lines (Q8):

```text
Cash at opening            3,000
Cash from bills          + 12,450
Credit received          +  1,500     ← paid back in cash at this counter today
Cash given back          −    500
...
Cash that should be in the drawer

QR in Hisabsar             9,800
  of it, credit received     700     ← paid back by QR today
Bills                         14
On credit                  4,500     ← sold today, not paid yet
```

*On credit* is not money in the drawer. It is shown so the owner sees why sales are higher than
cash plus QR.

## Who can do what

| Code | Allows |
| --- | --- |
| `customers.manage` | add and edit customers (also at the counter) |
| `sales.credit` | leave a bill on credit |
| `payments.receive` | receive a payment and reverse one |
| `ledgers.view` | see customers, statements, and the Credit card on Home |

The owner has them all (ADR 0007). The screens check these codes, never a role name.

## Why it is built this way

- **The bill is the record.** Credit is a payment method on the bill, like cash or QR, so a bill's
  payments always add up to its total, and the statement links back to the bill.
- **A ledger, not a balance field alone.** A number that is just changed loses its history; a ledger
  explains every rupee and can be printed for the customer.
- **Name and phone only.** Nothing more is needed to sell on credit; address and note are optional.
- **No limit** (Q10): in a small shop the owner knows the customer; refusing a sale at the counter
  would cost more than it saves.
- **Offline first** again: a customer who comes in during a power cut still gets their kurtha on
  credit, and nothing is lost when the counter comes back.

## Ideas to take away

- **Accounts receivable** is what customers owe the business; each customer's statement is a
  *subsidiary ledger*, and the sum of their balances is the figure on Home.
- **Ageing** is how accountants see old debts. Hisabsar's overdue figure is a one-bucket ageing
  (older than *N* days), worked out with the oldest-first rule (FIFO) instead of matching payments
  to bills.
- **Ids made on the device** (UUIDs) let a record exist before the server knows it. The price is
  handling two devices making the same real-world thing; an alias table is a small, honest answer.
- **Idempotency keys** (`clientUuid`) make "send again" safe for money: the server answers the same
  way twice and records once.

## Try it

After `make sample` on a fresh database (`make db-reset migrate sample`):

- Customers: six customers. **Kamala Khatri** is overdue (a bill 35 days ago). **Gita Thapa** paid
  part of what she owes today. **Anita Chaudhary** paid it all back by QR. **Rekha Tharu** never
  bought on credit.
- Open **Sita Sharma**: a credit bill 18 days ago with NPR 1,000 paid now, then a return 5 days ago
  that came off her credit. Print her statement.
- Home → Credit: owed in all, overdue, received. *See who is overdue* opens the list on Overdue.
- Cash & Day close: today's *Credit received* line (Gita's cash).
- Sell offline: turn off the network, name a new customer, pay by **Credit** with NPR 500 now, then
  turn the network back on and watch the customer and the bill arrive, in that order.

In code: `backend/apps/parties/` (models, services, selectors, API), the credit parts of
`backend/apps/sales/services.py` (`_take_off_credit`, `cancel_sale`), `frontend/src/features/customers/`,
`frontend/src/components/ui/CustomerPicker.tsx`, `frontend/src/lib/offline/customers.ts` and
`payments.ts`. Diagrams: ER §1f, class "Customers and credit", state "Customer payment",
activity 4e, sequence "Credit sold offline", DFD process 10.
