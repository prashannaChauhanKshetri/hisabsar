# Use case diagram

## What it shows
What each kind of user can do. Today only the **Owner** role exists (ADR 0007), and the Owner holds
every permission code. The other roles are **planned**; the permission codes behind them already
exist (plan §10.1), so adding a role is data, not new screens.

Mermaid has no native use-case diagram type, so this is drawn as a flowchart. Actors are boxes on
the left; use cases are rounded shapes inside the system boundary.

## Why it matters
Access is decided by **permission codes**, never by role names. The diagram is a map of those codes:
each use case corresponds to one or more codes, and every API view must declare which one it needs
(a test enforces this).

```mermaid
flowchart LR
    Owner[Owner - built]
    Manager[Manager - planned]
    Cashier[Cashier - planned]
    Stock[Stock keeper - planned]
    Accountant[Accountant - planned]
    Admin[Platform admin - planned]

    subgraph Hisabsar
        UC1([Log in / log out — built])
        UC2([Change display settings: language, BS/AD, theme, touch — built])
        UC3([Bill a sale: scan, discount, pay])
        UC4([Return or exchange])
        UC5([Cancel a bill with a reason])
        UC6([Manage products, variants, prices])
        UC7([Print barcode labels])
        UC8([Record purchases, pay suppliers — built])
        UC9([Correct and count stock — built])
        UC10([Customers: sell on credit, receive and reverse payments, print statements — built])
        UC11([Close the day: count cash, check QR])
        UC12([View Home and reports — Home built])
        UC13([Manage users, roles, devices])
        UC14([Create or suspend shops])
    end

    Owner --- UC1 & UC2 & UC3 & UC4 & UC5 & UC6 & UC7 & UC8 & UC9 & UC10 & UC11 & UC12 & UC13
    Manager --- UC3 & UC4 & UC5 & UC6 & UC7 & UC8 & UC9 & UC10 & UC11 & UC12
    Cashier --- UC3 & UC7 & UC10 & UC11
    Cashier -. "with manager PIN" .- UC4 & UC5
    Stock --- UC6 & UC7 & UC8 & UC9
    Accountant --- UC10 & UC12
    Admin --- UC14
```
