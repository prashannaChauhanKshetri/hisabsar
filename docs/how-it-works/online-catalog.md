# The online catalog

A page customers open on their phone, at `femina.hisabsar.com/shop`. It shows the kurthas the owner
chose, the sizes and colours in stock, and a button that asks the shop on WhatsApp.

## How it works

**The owner chooses.** Every product has a switch, "Show in the online catalog". It is in the
product's Details and on the Online catalog screen, which lists every product with its switch.
Nothing is shown until the owner turns the catalog on. The same screen sets:
- whether prices are shown or the page says "Ask for price";
- the WhatsApp number customers write to (the shop's phone if empty);
- the shop's TikTok profile.

These settings live in the shop's `settings` (`catalog/online.py`). Saving them writes only what
changed and records it in the audit log.

**The customer browses.** Django renders `/shop` and `/shop/A-12` itself (`catalog/shop_views.py`):
1. The shop comes from the subdomain, like every request.
2. If the catalog is off, the page is a 404.
3. `selectors.public_products` reads the chosen products still on sale, newest first, with their
   sizes, colours, stock and photos. That is four queries, however many products there are.
4. `catalog/shop.py` turns each product into a small object with only public fields: name, code,
   fabric, description, photos, price, and which sizes and colours are in stock.
5. A template draws it, in English or Nepali (`?lang=ne`).

**Asking.** Tapping a colour or a size is a link (`?colour=Maroon&size=M`). It narrows the photos
and the price. Sizes and colours that are not in stock are crossed out and cannot be tapped. "Ask
on WhatsApp" opens a chat with the shop, with the question typed in: "Hello, is Cotton Kurta Set
(M, Maroon) available?" and the page's link.

## Why

- **Server-rendered, not the React app (ADR 0018).** The customer gets about 10 KB of HTML and the
  photos, not 330 KB of app. Link previews on WhatsApp and Facebook read the photo and name straight
  from the HTML.
- **An allow-list, not "everything but the secrets".** The page gets a dataclass listing each public
  field. A new field on `Product` or `Variant`, a cost for example, cannot leak by accident.
- **"In stock", never a count.** A customer needs to know if M is there, not how many are left.
- **No JavaScript at all.** There is nothing to break on an old phone, and nothing for the security
  policy to allow.
- **WhatsApp, not a cart.** Femina sells face to face. The page brings the question to the owner;
  the bill is made at the counter as usual.

## Insights

- A size sold at the counter leaves the page within a minute: the page is read fresh and may be
  cached for 60 seconds.
- Changing a product's switch on the Online catalog screen and then typing a search used to save
  without saying so. The search replaced the row, and TanStack Query drops the callbacks given to
  `mutate()` when their component goes away. The toast now lives on the hook, which keeps working.
- In the HTML spec, an `<svg>` ignores the `hidden` attribute, so the page's icon sprite is hidden
  with CSS instead.

## Tests

- `catalog/tests/test_online.py`: the owner's settings, choosing products, permissions, other shops.
- `catalog/tests/test_shop.py`: the page is off until turned on; it shows only chosen products and
  never a cost or barcode; sizes in stock and the WhatsApp question; Ask for price and Sold out;
  never another shop's product; a product taken off sale leaves; the rate limit; the query count
  does not grow with products.
- `tests/e2e/online-catalog.spec.ts` (the owner) and `tests/e2e/shop.spec.ts` (the customer, with
  axe).
