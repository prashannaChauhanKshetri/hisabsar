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

## 3. Return or exchange (planned, plan §8.3)

```mermaid
flowchart TD
    A([Find the original bill]) --> B[Select lines and quantities]
    B --> C{Quantity more than sold<br/>minus earlier returns?}
    C -- yes --> B
    C -- no --> D{Exchange?}
    D -- yes --> E[Add new items] --> F
    D -- no --> F[Difference: refund or customer pays]
    F --> G[One RETURN/EXCHANGE sale:<br/>negative lines, stock added back]
    G --> H([Print, original bill unchanged])
```

## 4. Day close (planned, plan §12.7.9)

```mermaid
flowchart TD
    A([Close shift]) --> B[Count notes by denomination]
    B --> C[Expected cash = float + cash sales − refunds ± cash in/out]
    C --> D[QR total in Hisabsar vs Fonepay merchant app]
    D --> E{Any variance?}
    E -- yes --> F[Reason required]
    E -- no --> G
    F --> G[Sign off, session closed]
    G --> H([Printable day summary])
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
