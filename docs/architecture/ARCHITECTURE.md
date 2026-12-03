# Architecture Guide

**Pattern:** Modular monolith · **Runtime:** Node.js >= 20 / Next.js 15 App Router · **Database:** PostgreSQL 16
(Docker locally) · **ORM:** Drizzle ORM · **Docs rule:** ADR-030 (Doc-Touch Matrix).

## 1. Actual repository layout

```
src/
├── app/
│   ├── [locale]/            # Storefront: /, catalog, products/[slug], cart, checkout,
│   │                        # orders/[orderNumber], account, login, register,
│   │                        # admin/{,inventory,orders,products/new,bookings,jobs,users,my-*}
│   ├── actions/             # Server actions: auth, commerce, admin, portal, booking, contact, deliverables
│   ├── api/                 # health, ready, jobs/process, webhooks/{stripe,conekta}
│   ├── globals.css
│   └── layout.tsx           # returns children; [locale]/layout owns <html>/<body> + providers
├── components/              # layout, sections, catalog, cart, pdp, consent, account, booking, portal
├── config/store.config.ts   # brand, features, navigation, activeThemeConfig
├── i18n/                    # routing, request config, navigation
├── infrastructure/db/       # schema.ts (source of truth), client.ts, migrate.ts, seed.ts
├── modules/                 # implemented domains (see §2)
├── providers/               # cart-provider, cookie-consent-provider
└── themes/                  # types, presets, theme-provider, slot/screen contracts + registries,
                             # pack-loader, sample packs, importers live in scripts/
drizzle/                     # journaled migrations 0000–0002 + meta snapshots
scripts/                     # verify.sh, doctor.sh, setup.sh, seed.ts, migrate-16a.ts,
                             # import-theme-pack.ts, import-commerce-screens.ts, create-admin.ts
tests/                       # unit (18 files), integration (21 files), e2e (7 specs)
```

Reserved but **unimplemented** scaffolding directories (empty on disk):
`src/modules/{checkout,content,customers,fulfillment,generated-deliverables,notifications,seo,store-config}`.
Do not describe them as working code; either implement them or remove them in a dedicated issue.

## 2. Implemented domains

`ai-deliverables`, `auth`, `authorization`, `booking`, `cart`, `catalog`, `collaborators`, `deliverables`,
`email`, `identity`, `inventory`, `jobs`, `orders`, `payments`, `pricing`, `storage`.

Details per domain: `docs/domains/*.md`; map in `DOMAIN-MAP.md`.

## 3. Rules of engagement

1. **Schema is the source of truth** (`schema.ts`, ADR-029). Migrations are generated with `drizzle-kit` and
   applied by the journaled migrator; hand-written DDL in batch scripts is prohibited.
2. **Server-authoritative commerce**: cart and checkout go through server actions and PostgreSQL; the client
   provider mirrors server state, it does not own it.
3. **Row locking for money/stock**: inventory reservations use `SELECT ... FOR UPDATE`; the job queue uses
   `SELECT ... FOR UPDATE SKIP LOCKED`.
4. **RBAC at the action boundary**: `assertCan` in server actions; admin layout guards `/admin/*`;
   collaborators only receive operational fields for assigned work.
5. **Documentation is part of Done** (ADR-030): update the matrix rows for every touched subsystem.
6. **Evidence over assertions**: `bash scripts/verify.sh` (6 gates) before claiming completion.

## 4. Request/background flow

- Page (RSC) -> domain service -> Drizzle -> PostgreSQL.
- Mutations -> server action -> domain service -> revalidatePath.
- Async: enqueue row in `jobs` -> `POST /api/jobs/process` (CRON_SECRET) drains queues and runs booking
  maintenance (expiry sweep + 24h/1h reminders).
- AI deliverables: job -> provider adapter or deterministic fallback -> PDF -> MinIO -> presigned URL.
- Payments: order created `pending_payment` -> provider webhook (HMAC + replay ledger) -> paid/cancelled + stock.

## 5. Testing and verification

- Unit: pricing, i18n parity + key scanner, bookings, themes/screens, jobs, storage, email, payments, TOTP.
- Integration: live PostgreSQL, MinIO, Mailpit (no mocks).
- E2E: storefront, auth, admin, checkout, institutional/contact (Playwright + Chromium).
