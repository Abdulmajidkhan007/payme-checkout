# payme-checkout

A small storefront checkout built with **Next.js 16, TypeScript, PostgreSQL and Drizzle**, paid through
**Payme** (Uzbekistan). The interesting part is `POST /api/payme`: a Payme Merchant API (JSON-RPC)
webhook whose methods are **idempotent**, so Payme's retries can never charge an order twice.

> **Status:** the Payme flow is **simulated in tests**. It has **not yet been verified against the
> Payme sandbox** (that needs a merchant ID and key). The Docker setup has also not been run end to
> end yet (see [Verification](#verification)).

Screenshots: _to be added._

## Features

- Catalog (4 seeded products) → cart → order. Totals are computed on the server, in **tiyin**.
- "Pay with Payme": builds the base64 checkout link (`m`, `ac.order_id`, `a`, `c`). Switch between
  `checkout.paycom.uz` and `test.paycom.uz` with `PAYME_CHECKOUT_URL`.
- Payme Merchant API: `CheckPerformTransaction`, `CreateTransaction`, `PerformTransaction`,
  `CancelTransaction`, `CheckTransaction`, `GetStatement`, with Payme's error codes and states
  (`1`, `2`, `-1`, `-2`) and the 12-hour transaction timeout.
- Order page showing `pending` / `paid` / `cancelled` (auto-refreshes while pending).
- Responsive layout with dark/light mode (Tailwind v4).

## Architecture

```mermaid
flowchart LR
  Browser -->|HTTP| Nginx
  Payme[Payme servers] -->|"POST /api/payme (Basic auth)"| Nginx
  Nginx --> App["Next.js app<br/>(Route Handlers)"]
  App -->|Drizzle| PG[(PostgreSQL)]
  Browser -.->|"redirect: checkout link"| Checkout[checkout.paycom.uz]
  Checkout -.->|"JSON-RPC callbacks"| Payme
```

```mermaid
sequenceDiagram
  participant P as Payme
  participant A as /api/payme
  participant D as PostgreSQL
  P->>A: CheckPerformTransaction
  A->>D: read order (lock)
  P->>A: CreateTransaction (id = T)
  A->>D: lock order, insert transaction T (state 1)
  P-->>A: CreateTransaction (id = T) retry
  A->>D: lock order, find T → same response
  P->>A: PerformTransaction (T)
  A->>D: lock, state 1 → 2, order → paid
```

```
src/
  app/            pages and Route Handlers (api/orders, api/payme)
  components/     UI components (client components are marked "use client")
  db/             Drizzle schema and client
  lib/payme/      auth, errors, protocol types, service (business logic), JSON-RPC handler
  lib/            orders, cart store, money, env
drizzle/          generated SQL migrations
tests/            Vitest suites (run against a real PostgreSQL)
```

## Design decisions

1. **One `SELECT … FOR UPDATE` on the order serialises every Payme call for that order.** Retries
   and racing requests queue up behind the lock, re-read the transaction under it and return the
   stored result. This is simpler and easier to reason about than optimistic retries.
2. **Idempotency key = Payme's transaction id (`payme_id`, unique).** Replaying `CreateTransaction`,
   `PerformTransaction` or `CancelTransaction` returns the original response and writes nothing.
3. **"One active transaction per order" is enforced by the database**, not only by code: a partial
   unique index on `payme_transactions(order_id) WHERE state IN (1, 2)` is the backstop if the lock
   is ever bypassed.
4. **Expected failures are returned, not thrown, inside DB transactions.** A timed-out transaction
   must be marked cancelled *and* answered with `-31008`; throwing would roll the cancellation back.
5. **Money is an integer number of tiyin, and the server owns the price.** The client sends only
   product ids and quantities; Payme's `amount` is compared to the stored order amount exactly.
6. **JSON-RPC errors are returned with HTTP 200**, as Payme requires, and authentication
   (`Paycom:<KEY>`, compared with `timingSafeEqual`) runs before anything else.
7. **TypeScript 6.0.3, not 7.x:** `eslint-config-next@16.5.1` declares `typescript <6.1` as a peer,
   and I did not want to bypass the peer check with `--force`.

## Getting started

```bash
cp .env.example .env        # fill in PAYME_MERCHANT_ID and PAYME_KEY
docker compose up --build   # postgres + migrations/seed + app + nginx
# open http://localhost:8080
```

Local development without Docker:

```bash
npm ci
cp .env.example .env        # point DATABASE_URL at a local PostgreSQL
npm run db:migrate && npm run db:seed
npm run dev
```

### Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `PAYME_MERCHANT_ID` | Merchant id used in the checkout link (`m=`) |
| `PAYME_KEY` | Merchant key; the Basic-auth password Payme sends to `/api/payme` |
| `PAYME_CHECKOUT_URL` | `https://checkout.paycom.uz` or `https://test.paycom.uz` |
| `APP_URL` | Public base URL, used for the checkout return link (`c=`) |

No real credentials are committed; only `.env.example`.

## Tests

```bash
npm test      # needs PostgreSQL; set TEST_DATABASE_URL (default: postgres://postgres:postgres@localhost:5432/payme_test)
```

The suites call the real route handler against a real PostgreSQL and cover every method, repeated
requests, 12-hour expiry, wrong auth, wrong amount, order/transaction errors and **parallel**
requests (two `CreateTransaction` with the same id or different ids, many parallel
`PerformTransaction`, `Perform` racing `Cancel`). CI runs them against a PostgreSQL service
container, next to lint, typecheck and build.

## Verification

| What | State |
| --- | --- |
| Lint, typecheck, unit/integration tests, production build | Passing locally |
| Payme Merchant API behaviour | **Simulated in tests**; not verified against the Payme sandbox |
| `docker compose up` (app + postgres + nginx) | Written but **not yet run** (no Docker daemon in the authoring environment); CI builds the images |
| GitHub Actions workflow | Not yet run; first run happens on the pull request |

## Known limitations

- No Payme cabinet/sandbox run yet, so field-level details (e.g. exact error-code choices for
  account errors in `-31050…-31099`) follow the public docs but are unconfirmed.
- No user accounts: anyone with an order id can view that order.
- `orders.fulfilled` is a stand-in for real fulfilment; nothing in the UI sets it.

## License

See [LICENSE](LICENSE).
