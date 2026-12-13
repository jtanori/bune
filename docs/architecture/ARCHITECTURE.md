# Architecture Guide

**Pattern:** Modular monolith · **Runtime:** Node.js >= 20.9.0 / Next.js 16 App Router · **Database:** PostgreSQL 16
(Docker locally) · **ORM:** Drizzle ORM · **Docs rule:** ADR-030 (Doc-Touch Matrix).

## 1. Actual repository layout

```
src/
├── app/
│   ├── [locale]/            # Storefront: /, catalog, products/[slug], cart, checkout,
│   │                        # orders/[orderNumber], account, login, register,
│   │                        # admin/{,inventory,orders,products/new,bookings,jobs,users,my-*}
│   ├── actions/             # Server actions: auth, commerce, admin, portal, booking, contact, deliverables
│   ├── api/                 # health, ready, jobs/process, webhooks/{stripe,conekta},
│   │                        # v1/{catalog,cart,booking,checkout,auth,account,admin,contact}
│   ├── spec/                # GET /spec (OpenAPI 3.1) + /spec/agent (Markdown builder pack)
│   ├── globals.css
│   └── layout.tsx           # returns children; [locale]/layout owns <html>/<body> + providers
├── components/              # layout, sections, catalog, cart, pdp, consent, account, booking, portal
├── config/                  # store.config.ts (brand/features/nav) + headless.ts (API/CORS toggles)
├── i18n/                    # routing, request config, navigation
├── infrastructure/db/       # schema.ts (source of truth), client.ts, migrate.ts, seed.ts
├── modules/                 # implemented domains (see §2)
├── providers/               # cart-provider, cookie-consent-provider
└── themes/                  # types, presets, theme-provider, slot/screen contracts + registries,
                             # pack-loader, sample packs, importers live in scripts/
drizzle/                     # journaled migrations 0000–0008 + meta snapshots
scripts/                     # verify.sh, doctor.sh, setup.sh, seed.ts, migrate-16a.ts,
                             # import-theme-pack.ts, import-commerce-screens.ts, create-admin.ts
tests/                       # unit (18 files), integration (21 files), e2e (7 specs)
```

Reserved but **unimplemented** scaffolding directories (empty on disk):
`src/modules/{content,customers,fulfillment,generated-deliverables,notifications,store-config}`.
Do not describe them as working code; either implement them or remove them in a dedicated issue.

## 2. Implemented domains

`ai-deliverables`, `api` (transport projections/spec), `auth`, `authorization`, `booking`, `cart`,
`catalog`, `checkout` (headless orchestration), `collaborators`, `compliance` (legal documents), `contact`, `deliverables`, `email`,
`identity`, `inventory`, `jobs`, `marketing` (newsletter), `orders`, `payments`, `pricing`, `seo`,
`storage`.

Details per domain: `docs/domains/*.md`; map in `DOMAIN-MAP.md`.

## 3. Rules of engagement

1. **Schema is the source of truth** (`schema.ts`, ADR-029). Migrations are generated with `drizzle-kit` and
   applied by the journaled migrator; hand-written DDL in batch scripts is prohibited.
2. **Server-authoritative commerce**: cart and checkout go through server actions and PostgreSQL; the client
   provider mirrors server state, it does not own it.
3. **Row locking for money/stock**: inventory reservations use `SELECT ... FOR UPDATE`; the job queue uses
   `SELECT ... FOR UPDATE SKIP LOCKED`.
4. **RBAC at the action boundary**: `assertCan` in server actions; `/api/v1` uses
   `requireApiUser()` + `requireCapability()`; admin layout guards `/admin/*`; collaborators only
   receive operational fields for assigned work — the API projections omit every monetary field.
5. **Documentation is part of Done** (ADR-030): update the matrix rows for every touched subsystem.
6. **Evidence over assertions**: `bash scripts/verify.sh` (6 gates) before claiming completion.

## 4. Request/background flow

- Page (RSC) -> domain service -> Drizzle -> PostgreSQL.
- Mutations -> server action -> domain service -> revalidatePath.
- External API -> `/api/v1/*` route handler -> Zod -> domain service -> JSON (Bearer or cookie
  auth; `X-Cart-Id` for carts). Middleware applies the CORS allowlist and the optional
  `HEADLESS_STOREFRONT_ONLY` 404 guard. `/spec` and `/spec/agent` are generated from
  `src/modules/api/*` without a database call.
- Async: enqueue row in `jobs` -> `POST /api/jobs/process` (CRON_SECRET) drains queues and runs booking
  maintenance (expiry sweep + 24h/1h reminders) plus the due account-deletion sweep and the daily retention job.
- AI deliverables: job -> provider adapter or deterministic fallback -> PDF -> MinIO -> presigned URL.
- Payments: order created `pending_payment` -> provider webhook (HMAC + replay ledger) -> paid/cancelled + stock.

### Storefront browsing data access (ISS-190 / #176)

Home, catalog and PDP browse reads follow one boundary:

- **Route adapter → module query.** `catalog-data.ts` and `product-data.ts` are thin route-owned
  adapters (the file names `PAGES_SPEC` §3.1–3.3 already requires). Query parsing lives in
  `src/modules/catalog/browse-filters.ts` (pure: whitelists, caps, wildcard escaping — no DB), the
  query shape in `src/modules/catalog/browse.ts`, and the shared bounded-page policy in
  `src/lib/pagination.ts` (used by the admin lists too — one policy, two footers). Routes never
  filter, sort, slice or enrich in JavaScript.
- **Constant statements, not N+1.** Catalog pages issue **two** statements (count + page rows) plus
  the category filter list. Lite's `catalog/featured.ts` reads the ranked grid, eligible manual
  product, stock, prices and covers in **one** SQL statement. The selection setting and active
  category list are separate queries; they are not in the catalog snapshot. PDP is **one**
  relational read (product + every variant + inventory + images + options). The original before/after
  measurements on the same database were catalog 69 → 4 and home 19 → 3 statements
  at 33 products, and the catalog stays at 4 at 333 products where the old loop grew per row.
  `tests/integration/catalog-storefront.test.ts` checks query counts; `storefront-featured.test.ts`
  also counts the pinned read while another session commits a change.
- **Display variant.** Cards price and stock from the first variant ordered `is_active DESC,
  created_at, id` (active preferred, all-inactive fallback); PDP keeps every variant. A correlated
  `left join lateral ... limit 1` is the probe.
- **Two-stage page shape.** `loadCatalogPage` selects the page's row ids first and projects the
  display variant for those rows in the same statement. Correlating the lateral across the whole
  sort walk measured **63.2 ms vs 3.4 ms** at offset 9,480 on the 10k seed, so the predicate order
  ("filter and sort first, probe second") is part of the query contract, not an implementation
  detail. `inStock`/`price-*` pull the probe into the first stage because they need it as a
  predicate/sort key; the default order does not.
- **Rendering.** All three routes export `dynamic = "force-dynamic"` because the localized shell
  reads cookies (theme/session) and catalog/PDP read request headers (`searchParams`, CSP nonce).
  That is measured behaviour, not a new cache decision: `revalidate` is inert under it. A cacheable
  storefront shell would need its own ADR; CDN headers and tag invalidation belong to #83.
- **Index policy.** No index was added. At 10,000 products the shipped shape runs page 1 in 0.6 ms,
  the deepest page in 3.4 ms and the slowest case (`price-asc`, a sort over the display price) in
  33.9 ms against a 250 ms budget; the partial browse index measured inside that noise band.
  `scripts/bench/storefront-catalog.ts` re-measures before any index is considered.

### Legal rendering and governance (ISS-125/126 / ADR-032)

`/[locale]/{privacy,terms,cookies,shipping,refunds,accessibility}` → shared server
`LegalDocumentPage` → tagged/locale-keyed `getLegalBundle` → repeatable-read
PostgreSQL settings/documents/published-history snapshot → safe interpolation →
plain React text. Empty/unavailable tables use explicitly marked draft defaults;
a live draft never replaces a verified last published snapshot. Mismatched
published rows show safe history/draft plus an integrity warning, and readiness
blocks. Archive history carries immutable withdrawal boundaries; restore-to-draft
is audited/CAS-guarded and requires new reviewed publication to go live. Cache tag `legal` has a
60-second TTL and is invalidated by owner writes (ISS-126).

The locale layout passes public `LegalIdentity` strings to the footer/slot, not a
DB handle or public env setting. `config/legal.ts` is server-only. Base packs and
readiness are pure domain code; the insert-only legal seed uses the direct
migration connection and never creates demo users. See `docs/domains/compliance.md`.

Owner pages/actions check `legal:manage` against the current DB session. Edits
use settings revision/document version checks under transactional locks; reviewed
publication appends immutable history and a body-free audit entry. Base + opt-in
Mexico templates remain drafts until explicitly reviewed. The MX identity block
is outside theme footer replacement. Web/API checkout validates both acceptances,
resolves uncached active versions/time and persists them through
`createCheckoutSession` → `orderService.checkout`; demo versions are marked and
replays retain original acceptance. Both locales' dashboard/CLI checks use the
same pure evaluator. Unknown mode fails closed, and outages retain an explicit
unavailable statutory-identity region. Checkout only resolves new consent for
new orders; settled/pending replay preserves the original snapshot despite later
legal unreadiness. Preflight may defer an entirely absent pre-0007 legal schema
only with a verified applied journal prefix; backup stays before migration/seed
and the strict post-migration legal gate decides before deploy. Standalone audit
never defers; seed-script existence is not clearance. Owner E2E mutations use a
separate local migrated database and app/cache, never shared history restoration.

## 5. Testing and verification

- Unit: pricing, i18n parity + key scanner, bookings, themes/screens, jobs, storage, email, payments, TOTP,
  OpenAPI route coverage, headless CORS/allowlist.
- Integration: live PostgreSQL, MinIO, Mailpit (no mocks); the headless API journey proves a
  zero-cookie browse → cart → reserve → checkout → order flow, collaborator revenue opacity, and
  account ownership guards.
- E2E: storefront, auth, admin, checkout, institutional/contact (Playwright + Chromium).

Job failure records now use fixed public descriptions rather than arbitrary exception messages; existing records are not retroactively sanitized.
