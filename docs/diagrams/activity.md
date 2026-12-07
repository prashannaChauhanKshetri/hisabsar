# Activity diagrams

## What it shows
The step-by-step flow of the main tasks, with decisions (diamonds) and outcomes.
- **Built:** login.
- **Planned:** checkout, return/exchange, day close and offline sync, following plan §8.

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

## 2. Checkout (planned, plan §8.1)

```mermaid
flowchart TD
    S([Scan barcode or search]) --> V[Find variant in the device's catalog copy]
    V --> C[Add to cart, flash line, beep]
    C --> M{More items?}
    M -- yes --> S
    M -- no --> DSC{Discount above role limit?}
    DSC -- yes --> PIN[Manager PIN] --> PAY
    DSC -- no --> PAY[Choose payment: cash / QR / udhaaro / split]
    PAY --> OK{Payments equal total?}
    OK -- no --> PAY
    OK -- yes --> SAVE[Save bill to outbox with client_uuid<br/>and next bill number of this register]
    SAVE --> PRINT[Print bill]
    PRINT --> DONE([Success screen: bill no., total, change])
    SAVE -. "in the background" .-> SYNC[[Sync to server when online]]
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

## 5. Offline sync (planned, plan §8.4)

```mermaid
flowchart TD
    A([Online again, or every 60 s]) --> B[Pull catalog changes since cursor]
    B --> C{Outbox has bills?}
    C -- no --> Z([Idle])
    C -- yes --> D[Push oldest bill with its idempotency key]
    D --> E{Server answer}
    E -- "saved / already saved" --> F[Delete from outbox] --> C
    E -- "network error" --> G[Keep it, retry later] --> Z
    E -- "rejected" --> H[Keep it, badge shows Sync failed,<br/>owner alerted after 1 hour] --> Z
```
