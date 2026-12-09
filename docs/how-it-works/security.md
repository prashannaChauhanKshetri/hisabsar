# Security: headers, passwords and sessions

Phase 3A checked Hisabsar against a published standard, **OWASP ASVS level 2**, and filled the gaps
it found. The full list, requirement by requirement, is `docs/security/asvs-l2.md`. This page
explains the four things that were built, and the ideas behind them.

## 1. Security headers: rules the browser enforces

A web server can send **headers** with each answer that tell the browser what the page may do. They
live in one file, `infra/caddy/security-headers.caddy`. Caddy will send them in production (0c).

- **Content-Security-Policy (CSP)** lists where scripts, styles, images and connections may come
  from. Hisabsar allows scripts **only from its own files, never written inline in the page**.
  The usual attack on a web app, *cross-site scripting*, slips a `<script>` into the page through
  some text, such as a customer's name. Under this policy the browser refuses to run it, even if a
  bug let it in. Two allowances, each for a reason (ADR 0016):
  - `'wasm-unsafe-eval'`: the camera scanner's decoder is WebAssembly, and starting it needs this.
    It does not allow JavaScript's `eval()`.
  - `'unsafe-inline'` for styles: Mantine writes the theme into `<style>` tags as the app runs.
    A style cannot run code.
- **frame-ancestors 'none'**: no other site may show Hisabsar inside a frame. Otherwise a page could
  lay invisible buttons over it and trick a click (*clickjacking*).
- **Strict-Transport-Security (HSTS)**: once seen, the browser uses only HTTPS for a year.
- **X-Content-Type-Options: nosniff**: a file is treated only as what the server says it is, so an
  uploaded photo can never run as a page.
- **Referrer-Policy**: other sites see only `hisabsar.com`, never the page address (which may hold
  a search for a customer).
- **Permissions-Policy**: the camera for this site only (for scanning); microphone, location, USB
  and the rest switched off.

**How it is tested.** The Vite *preview* server, which serves the built app to the end-to-end tests,
reads the same file. So the tests run the app exactly as production will. `security.spec.ts` opens
every screen and fails if the browser refuses anything. Then it writes a script into the page, as an
attacker would, and checks that it does not run.

## 2. Leaked passwords are refused

Billions of real passwords have leaked from other sites, and attackers try them first. When a
password is set, Hisabsar asks the **Pwned Passwords** service whether it is among them, without
telling the service the password:

1. Hash the password with SHA-1: `kurtha-shop-2083` → `01CAB…` (40 characters).
2. Send **only the first 5 characters**. Each 5-character start is shared by hundreds of leaked
   hashes, and by countless passwords never leaked, so the service cannot tell which one is meant.
   This is called *k-anonymity*.
3. The service sends back every leaked hash that starts with them (padded with fake ones, so the
   size of the answer says nothing). Hisabsar looks for the rest of the hash in that list, here.

If the service does not answer in 2 seconds, the password is accepted. The minimum length and the
list of common passwords still apply, and setting a password never fails because another company's
server is down. Today this guards `manage.py changepassword`; the change-password screen will use it
too.

## 3. Log out all devices

For a lost phone, or a password someone else may know. Settings → Account → **Log out all
devices**. Each person can do it for their own sessions.

**How it ends sessions on other devices.** When you log in, Django stores in your session a *hash*
of your password. On every request it compares that hash with the user's current one, and ends the
session if they differ. That is why changing a password logs out everywhere. Hisabsar adds a number
to it, the user's `session_generation`. **Log out all devices** raises the number by one, so every
existing session stops matching at its next request, wherever it is. There is no list of sessions
to search and delete.

At generation 0 the hash is exactly Django's own, so sessions made before this existed kept working.

What it leaves alone: the counter a device is set to, and bills waiting on it. Those belong to the
device, not to the person. They are sent once someone logs in there again. This device must have
sent its own bills first, as with a normal logout.

## 4. Smaller fixes

- **Each Excel file downloaded is in the audit log** (`report.downloaded`). A file takes the
  shop's figures out of the shop.
- **API answers are never cached** (`Cache-Control: no-store`). A shared computer's browser or a
  proxy must not keep a copy of sales or credit.
- **`pnpm audit` in CI**, beside `pip-audit`: a known hole in a JavaScript package fails the build.
- **A new session ID at every login** now has its own test. Otherwise someone who planted an ID
  before login (*session fixation*) would share the session afterwards.

## Insights

- **Defence in depth.** React already escapes text; the CSP is there for the day a bug does not.
  RLS is there for the day a query forgets the shop. Each layer assumes the one before it failed.
- **Fail open or fail closed?** A security check usually fails closed (refuse when unsure). The
  leaked-password check fails *open*, because it is an extra layer over rules that still hold, and
  failing closed would let an outside outage stop a shop from setting a password.
- **One source of truth.** Headers copied into two places drift apart. Reading one file in both
  production and tests means the tests check what will really be sent.
- **Not done, on purpose.** Two-factor sign-in was considered and left out by the owner (ADR 0011,
  Q24). The checklist marks it so, rather than hiding it.
