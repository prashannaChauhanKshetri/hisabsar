# Keeping shops apart

Hisabsar is **multi-tenant**: one server and one database serve many shops (tenants). Femina is the
first. A shop must never see another shop's products, bills or customers, even through a bug.

## How it works

1. **The shop comes from the web address only.** `femina.hisabsar.com` → the shop whose slug is
   `femina`. `TenantMiddleware` (`apps/tenancy`) reads the `Host` header, finds the shop, and refuses
   an unknown one (`tenant_not_found`). No form field, header or query string can choose a shop.
2. **Code filters by shop.** Every per-shop model inherits `TenantModel`, and is read through
   `Model.objects.for_tenant(tenant)`.
3. **The database filters by shop too.** Every per-shop table has PostgreSQL *row-level security*
   (RLS): a policy that says "only rows whose `tenant_id` equals `app.tenant_id`". The middleware
   opens a transaction and runs `SET LOCAL app.tenant_id = '<shop id>'`, so the policy knows which
   shop the request is for.
4. **The app cannot switch the policy off.** The app connects as `hisabsar_app`, a role that owns no
   tables. In PostgreSQL a table's owner and a superuser skip RLS; this role is neither, and the
   policy is *forced*. Migrations run as a different role (`hisabsar_owner`).

So there are two locks on the door. If a developer forgets `for_tenant()`, the database still returns
only Femina's rows, never another shop's.

## Why it is built this way

- **Defence in depth.** One layer (code) is easy to forget in one query out of hundreds. The second
  layer (the database) applies to every query, including ones written next year.
- **The address, not the login, decides the shop.** One person may work in two shops. Taking the
  shop from the address means a request can only ever be about the shop on screen. The login is
  then checked against that shop: a membership is needed (`Membership`: user + shop + role).
- **IndexedDB is per address too.** The browser keeps each site's storage apart by origin
  (`https://femina.hisabsar.com`), so the counter's offline copy of the catalog is per shop for free.

## Ideas to take away

- **Make the safe thing automatic.** A rule that depends on every developer remembering it will be
  broken. Put the rule where it cannot be skipped (here, in the database).
- **Test the bad case.** Every endpoint has a *cross-tenant test*: log in to another shop and try to
  read or change Femina's data. Tests also run as the real `hisabsar_app` role, and were checked to
  fail when the policy is weakened. A test that cannot fail proves nothing.
- `get_or_create` does not copy the `for_tenant()` filter into the row it creates. RLS refused such
  rows, which is how that was found: the second lock caught a mistake in the first.

## Try it

```bash
make db-up migrate sample && make backend-dev   # then `make dev` in another terminal
```

Open `http://femina.localhost:5173` and log in as `owner@femina.test` / `femina-demo-2083`. Then
open `http://nosuchshop.localhost:5173`: there is no such shop, so there is nothing to log in to.

In code: `apps/tenancy/middleware.py`, `apps/core/migrations/*` (`EnableTenantRLS`), and any
`test_another_shops_…` test, e.g. `apps/inventory/tests/test_stock_api.py`.
