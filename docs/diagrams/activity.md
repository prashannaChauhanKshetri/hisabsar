# Activity diagrams

## What it shows
The step-by-step flow of the main tasks, with decisions (diamonds) and outcomes.
- **Built:** login, checkout, return/exchange, day close, import, stock corrections and counts,
  buying from a supplier, credit and paying it back, and offline sync.
- **Planned:** the cash book (2F), following plan §8.

## Why it matters
These flows hold the shop's money rules:
- Nothing is ever deleted.
- Totals are recomputed by the server.
- The counter never stops because of the network.

## 1. Login (built)

```mermaid
flowchart TD
    A([Open the shop's address]) --> B{Session for this shop?}
    B -- yes --> Z([Show the page asked for])
    B -- no --> C[Show login, server sets CSRF cookie]
    C --> D[Enter email and password]
    D --> E{Email + IP locked?<br/>5 failures, 15 min}
    E -- yes --> L[Answer 429 account_locked]
    L --> D
    E -- no --> F{Password correct?}
    F -- no --> G[Count failure, answer invalid_credentials]
    G --> D
    F -- yes --> H{Active member of this shop?}
    H -- no --> G2[Answer invalid_credentials:<br/>same as a wrong password]
    G2 --> D
    H -- yes --> I[New session id, reset failure count, audit 'login']
    I --> Z
```

## 2. Checkout (built, 1C; plan §8.1)

```mermaid
flowchart TD
    S([Scan with the camera or a scanner, or search and tap]) --> V[Find the variant in the device's catalog copy]
    V --> PICK{One size and colour?}
    PICK -- no --> VP[Variant picker: size and colour] --> C
    PICK -- yes --> C[Add to cart]
    C --> M{More items?}
    M -- yes --> S
    M -- no --> DSC[Line and bill discounts, NPR or %; the owner has no limit]
    DSC --> PAY[Pay: cash, QR or both; an exchange pays with the items brought back]
    PAY --> OK{Paid in full?}
    OK -- no --> PAY
    OK -- yes --> SAVE[Save the bill in the outbox with its client_uuid<br/>and this counter's next number]
    SAVE --> DONE([Bill saved: number, total, change, Print bill;<br/>Send on WhatsApp if the customer has a mobile])
    SAVE -. "at once, and again until the server has it" .-> SYNC[[Offline sync, diagram 5]]
```

## 3. Return or exchange (1D.3, 1D.4; ADR 0014, 0015)

```mermaid
flowchart TD
    A([Open the bill on Bills]) --> B[Choose items and quantities,<br/>damaged or not]
    B --> C{More than sold<br/>minus earlier returns?}
    C -- yes: not allowed --> B
    C -- no --> D{Exchange?}
    D -- no --> R[Give the money back:<br/>cash, or QR ticked as sent]
    R --> S[Return + refund saved;<br/>stock back unless damaged]
    S --> T([Print the return slip])
    D -- yes --> E[Sell screen: choose new items]
    E --> F{New bill more than<br/>the returned value?}
    F -- yes --> G[Customer pays the difference]
    F -- no --> H[Shop gives the difference back]
    G --> I[New bill saved on the device;<br/>part paid by Exchange]
    H --> I
    I --> J[[Sync: new bill and return<br/>saved together, or refused together]]
    I --> K([Print the new bill])
```

## 4. Day close (built, 1E.2; plan §12.7.9)

```mermaid
flowchart TD
    A([Close the day]) --> B{Online, and nothing waiting on this device?}
    B -- no --> B1[Button disabled, with the reason] --> A
    B -- yes --> C[Count each note: 1000, 500, 100, 50, 20, 10, 5; coins as one amount]
    C --> D[Counted against expected = float + cash taken − cash given back + cash in − cash out − expenses]
    D --> E[Type the merchant app's QR total; compare with QR taken − QR given back]
    E --> F{Any difference, even NPR 5?}
    F -- yes --> G[Reason required]
    F -- no --> H
    G --> H[Close the day]
    H --> I{Did bills or refunds arrive while counting?}
    I -- yes --> J[Refused: day_changed; figures refreshed] --> D
    I -- no --> K[Day closed, signed by the user; count and expected figures kept]
    K --> L([80 mm day summary, printed and signed])
```

## 4b. Import products from a file (built, 1G)

```mermaid
flowchart TD
    A([Products → Import]) --> B[Download the template: Excel or CSV]
    B --> C[Fill it: one row per size and colour]
    C --> D[Upload the file]
    D --> E{Readable? .xlsx or .csv, up to 5 MB and 10,000 rows, a header with Design code, Name and Price}
    E -- no --> E1[Refused with the reason; nothing saved] --> C
    E -- yes --> F[Preview, nothing saved: new products, sizes and colours, opening stock, new categories, sizes and colours]
    F --> G{Any problem? row and column for each}
    G -- yes --> G1[Import disabled; fix the file] --> C
    G -- no --> H[Import]
    H --> I{This clientUuid already imported?}
    I -- yes --> I1[The earlier import is returned; nothing saved twice]
    I -- no --> J[Lock the barcode sequence, check the file again]
    J --> K{Still no problems?}
    K -- no --> K1[Refused: import_has_problems; nothing saved] --> F
    K -- yes --> L[In one transaction: new categories, sizes, colours, products and variants with barcodes; OPENING stock movements; the import batch; an audit entry]
    L --> M([Imported: see the products, print their labels])
    I1 --> M
```

## 4c. Correct stock and count a shelf (built, 2B)

```mermaid
flowchart TD
    A([Stock]) --> B{What happened?}
    B -- "one piece damaged, lost or found" --> C[Correct stock: reason, pieces, note]
    C --> D{Reason fits the direction? OTHER has a note?}
    D -- no --> C
    D -- yes --> E[ADJUSTMENT movement with the reason; the books change by that much]
    B -- "the shelf may not match" --> F[Count stock]
    F --> G[Scan each tag; a tag scanned again counts one more]
    G --> H[Review: books now vs counted]
    H --> I{Looks right?}
    I -- no --> G
    I -- yes --> J[Post with a note]
    J --> K[Books locked, read again; the count and its lines saved]
    K --> L[COUNT_CORRECTION for each item that differs; items not counted are left alone]
    E --> M([History shows the change and the balance after it])
    L --> M
```

## 4d. Buy from a supplier, pay, cancel (built, 2C)

```mermaid
flowchart TD
    A([New purchase]) --> B[Choose the supplier, or add one]
    B --> C[Bill number and date as on the supplier's bill; shows VAT?]
    C --> D[Scan or type each item: pieces, cost each]
    D --> E[Paid now: all, part or on credit; cash, bank or QR]
    E --> F{Anything missing?}
    F -- yes --> D
    F -- no --> G[Review: pieces into stock, costs that change, owed after]
    G --> H{Save?}
    H -- back --> D
    H -- save --> I{Same supplier bill number already posted?}
    I -- yes --> J[Answer 409 supplier_bill_exists] --> C
    I -- no --> K[Lock supplier, items, stock levels; VAT per line, half up]
    K --> L[PURCHASE movements; each item's cost becomes the latest]
    L --> M[Ledger PURCHASE; PAYMENT too if paid now; balance after]
    M --> N([The purchase opens: print its labels, one per piece])

    O([Pay supplier]) --> P{More than owed?}
    P -- yes --> Q[Answer 409 more_than_owed]
    P -- no --> R[Payment and ledger PAYMENT; never touches the drawer]

    S([Cancel purchase]) --> T[Reason required]
    T --> U[CANCEL_REVERSAL movements; stock may go below zero]
    U --> V{Cost still the one this bill set, and no later purchase?}
    V -- yes --> W[Restore the cost before]
    V -- no --> X[Keep the cost]
    W --> Y[Ledger PURCHASE_CANCELLED; the bill keeps its number]
    X --> Y
```

## 4e. Sell on credit, take a piece back, receive the rest (built, 2D)

```mermaid
flowchart TD
    A([Checkout: Credit]) --> B{Customer named?}
    B -- no --> C[Choose customer: search on the device, or add name and phone] --> B
    B -- yes --> D[Paid now, optional: cash or QR]
    D --> E{Paid now less than the total?}
    E -- no --> F[Not credit: pay by Cash or QR instead] --> D
    E -- yes --> G[Shows: on credit, and what they will owe after this bill]
    G --> H[Complete sale: saved on the device, printed with the customer and the credit]
    H --> I[Sent: new customers first, then the bill; ledger CREDIT]

    J([Return from a credit bill]) --> K[Choose the pieces]
    K --> L[Off what they owe: up to the bill's credit not yet taken off, never below 0]
    L --> M{Anything left over?}
    M -- yes --> N[Give it back in cash or QR]
    M -- no --> O[No money changes hands]
    N --> P[Ledger RETURN; the slip prints both apart]
    O --> P
    J -.-> Q[Exchange? Refused for a credit bill: return, then sell]

    R([Receive credit at the counter]) --> S[Choose the customer]
    S --> T[Amount: what they owe, never more]
    T --> U{Cash or QR?}
    U -- cash --> V[Into this drawer: Credit received at Day close]
    U -- QR --> W[Into today's QR check]
    V --> X[Saved on the device, sent after bills and cash; ledger PAYMENT]
    W --> X
```

## 5. Offline sync (built, 1C.6 and 1F; plan §8.4)

```mermaid
flowchart TD
    A([A bill or cash step saved, back online, or a retry]) --> B{Online?}
    B -- no --> Z([Keep everything on the device; Sell keeps working for 12 hours])
    B -- yes --> D[Push the oldest waiting bills of one counter, up to 50, with their client_uuid]
    D --> E{Server answer, per bill}
    E -- "saved, or already saved" --> F[Remove it from the outbox]
    E -- "saved under the next free number" --> R[Keep it to show: printed as …, offer a reprint]
    E -- "refused" --> H[Keep it with the reason; Try again in Bills to send]
    E -- "no answer: network cut" --> G[Keep it; retry in 2 s, 4 s, 8 s … up to 5 min]
    F --> MORE{More waiting?}
    R --> MORE
    H --> MORE
    MORE -- yes --> D
    MORE -- no --> CASH[Push the day's cash steps the same way, after the bills]
    CASH --> PULL[Pull catalog changes since the cursor; again every 60 s]
    PULL --> Z2([Idle])
    G --> Z2
```

Tested in `tests/e2e/hardening.spec.ts` (1F): an answer lost after the server saved, two tabs pushing
at once, two counters offline together, and 150 bills with 20 cash steps over eight hours offline.
