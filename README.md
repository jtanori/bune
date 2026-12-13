# Production-Ready Single-Store Commerce Starter

A modular monolith e-commerce & consultation booking starter built on **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **PostgreSQL 16**, **Drizzle ORM**, **Stripe & Conekta**, **next-intl**, **MinIO/S3 Storage**, **Jitsi Meet**, **3-Layer Theming/Screen Packs**, and **Durable Async Jobs**.

**Starter version:** `0.1.2` (tracked in [`STARTER_VERSION`](./STARTER_VERSION)). Downstream copies upgrade by merging `v*` tags from an `upstream` remote — see [`docs/guides/STARTER-UPGRADES.md`](docs/guides/STARTER-UPGRADES.md).

## Bune.mx Lite

`bune-retail` is the default across localized pages, including admin. It takes precedence over
`commerce_theme`; light/dark/system mode and comfortable/compact density still work. Set
`THEME_PACKS=none` and restart for the pack-free fallback, not to undo shared components or ranking.

**Home product:** Admin → Operations → Configuration → Business → **Home page featured product**.
Search by name or slug, choose one in-stock product and save, or choose Automatic. Both locales
read the selection and current product details without a redeploy. Use the product editor to
upload its photo. If the selection is missing, unavailable or temporarily unreadable, the hero
uses the first grid item without changing the saved selection. If no products qualify, it links
to the unfiltered catalog. A sold-out catalog is not necessarily empty. Keep fallback copy and
metadata in both `messages/` catalogs and `src/config/brand.ts` neutral; `src/config/navigation.ts`
links to the catalog without assuming any one category exists. The admin editor requires a fresh
settings read before it offers either form.

The grid and any pinned product share one catalog snapshot, even for a pin outside the grid.
The grid excludes blank titles and ranks up to four products by **amount saved** against the
display variant's compare-at price, not percent. It compares one currency (MXN preferred if
available) and does not set or convert checkout currency.

**Release blocked:** [currency mismatch (F01)](docs/planning/BUNE-RETAIL-STOREFRONT-PLAN.md#upstream-currency-dependency),
cart drawer synchronization (F02) and orders for inactive variants (R04) remain open in Bune.
The [Lite checklist](docs/planning/BUNE-RETAIL-STOREFRONT-PLAN.md#pending-lite-fixes) separates
upstream work from [local verification after Bune #36](docs/planning/BUNE-RETAIL-STOREFRONT-PLAN.md#local-verification-record).
The [Gemini creative library](docs/planning/BUNE-GEMINI-CREATIVE-PLAN.md) is a proposal for after
Lite is verified in production, not a current feature.

**Design-system status:** all 14 storefront slots and all ten built-in `CommerceScreen` defaults are
wired. Only `LandingScreen` and `CatalogScreen` have bundled screen-pack overrides. The component
catalog, static design audit and CSS freshness checks run in `npm run verify`; static checks do not
replace visual approval. See [the runtime spec](docs/specs/THEMING_SPEC.md) and
[design audit](docs/planning/DESIGN-SYSTEM-AUDIT.md).

---

## 🏛 Architecture & Engineering Standards

- **Deployment**: Single-store per deployment, Vercel-ready, containerized local infrastructure.
- **Strict Integer Minor-Unit Pricing**: All amounts represented as `priceInCents` (integer). Zero floating-point rounding errors.
- **Concurrency-Safe Inventory & Booking Slots**: Pessimistic row locking (`SELECT FOR UPDATE`) for stock reservations; bookings require positive time windows and PostgreSQL prevents overlapping `pending` / `confirmed` sessions for the same collaborator (half-open intervals allow back-to-back sessions).
- **Role-Based Access Control (RBAC)**:
  - `customer`: 5-tab self-service account portal (`overview`, `sessions`, `orders`, `deliverables`, `security`).
  - `collaborator`: Operational-only specialist portal scoped strictly to assigned orders and consultation sessions with **zero revenue exposure**.
  - `admin`: Store backoffice, catalog, inventory, order, booking, and specialist management.
  - `owner`: All admin capabilities plus owner governance and legal/compliance management.
- **Calendar & Consultation Booking Engine**:
  - Weekly recurring specialist availability (`dayOfWeek`, `startMinutes`, `endMinutes`) + date-range exceptions (`blocked` / `open`).
  - Per-variant session durations (`booking_configs.durationMinutes`, `bufferMinutes`, `assigneeMode: "any" | "specific"`).
  - State machine enforcing a 24-hour customer cancellation cutoff and 10-minute specialist no-show grace period. Rescheduling cutoff/availability limitations require operational review (see the legal guide).
  - Open-source **Jitsi Meet** integration with unguessable room names and one-click voice-only fallback URLs.
- **3-Layer Theming, Slot & Full-Screen Override Engine** (contract: `docs/specs/DESIGN-SYSTEM_SPEC.md`, runtime in `docs/specs/THEMING_SPEC.md`):
  - **Layer 1 (Tokens)**: three core presets plus bundled `atelier-sample` and `bune-retail` presets emit the complete §3.3 color, type, spacing, shape, elevation, motion, layout, geometry, and density contract as checked-in CSS (64 semantic colors per light/dark mode, every one with raw and `-rgb` channels so Tailwind alpha utilities work). 33 contrast pairs per preset per mode are asserted by unit tests. The server renders allowlisted `<html data-theme data-mode data-density>` settings (no inline theme style/script); reduced-motion and compact-density rules are included.
  - **Layer 2 (Slots)**: 14 typed `StorefrontSlotName` regions (`<StoreSlot />`), each with a props contract, a real default component, and at least one usage (`tests/unit/storefront-slot-usage.test.ts` enforces usage or an explicit reservation). Packs register overrides through `registerThemePack`.
  - **Layer 3 (Full Screens)**: `<CommerceScreen />` + `registerCommerceScreensPack` for the ten storefront screen keys. All ten keys resolve to a built-in default template (`src/components/surfaces/commerce-screen-defaults.tsx`), retain route-authored content as `children` when overridden, and have integration contract coverage. **2 of 10** have bundled pack implementations (`LandingScreen`, `CatalogScreen` in `editorial-reference`); the other eight are complete defaults, not missing screens. Portal surfaces (admin shell/template, account, auth, legal, error) are implemented as templates, not as screen-pack keys. A **2-Step AI Agent Prompt Pipeline** plus component-build and audit prompts live in [`docs/prompts/`](docs/prompts/).
- **Theme reference rule**: supplied pages are approved visual targets; theme packs should recreate as much of their visual composition as current stack contracts allow. Capture filenames do not create routes or features. Preserve stack-owned behavior, authorization, data boundaries and governed legal content; evaluate feature gaps separately, with upstream deciding shared support and downstream extensions carrying downstream risk. Custom landing/screen compositions and bespoke flows require explicit scope. See the [reference-to-pack workflow](docs/guides/THEME-REFERENCE-WORKFLOW.md).
- **Idempotent Checkout & Multi-Provider Payments**: Point-in-time immutable order and address snapshots with unique idempotency keys across Stripe Checkout, Conekta (OXXO cash vouchers + cards), and Instant Test Provider with webhook deduplication (`processed_webhook_events`).
- **Headless JSON API & Agent Spec**: Versioned `/api/v1/*` endpoints over the existing domain services, Bearer-token auth (cookie optional), `X-Cart-Id` carts with zero cookie dependency, strict CORS allowlist, collaborator revenue-opacity projections, and self-describing `GET /spec` (OpenAPI 3.1) + `GET /spec/agent` (Markdown build recipes).
- **Production Release Gate**: `scripts/release-audit.sh` adds env/security/migration/debt and legal-readiness checks to the verification suite. `.github/workflows/release.yml` is the sole production deploy path; preflight and the post-migration legal gate evaluate actual legal state and upload release evidence. The manual `npm run deploy:booking-0021-cutover` launcher dispatches its protected app-first release and, only after successful deployment smoke, the reusable 0021 contract workflow; it does not alter production settings itself. See [Database migrations](docs/guides/DATABASE-MIGRATIONS.md).
- **Contact Inbox**: storefront enquiries persist to `contact_messages` **before** the store is notified, so a mail outage never loses a message. Notifications send from the store address with the visitor as `Reply-To` (no `From` spoofing), a hidden honeypot plus a fixed-window limit keep spam out, and `/admin/contact` exposes audited status transitions (`contact:manage`). Contract: `docs/domains/compliance.md` §Contact inbox.
- **Durable Async Background Queue**: PostgreSQL-backed job queue leveraging `SELECT FOR UPDATE SKIP LOCKED` for concurrent workers with exponential retry backoff.
- **Privacy / ARCO**: data-subject access export plus a staff-operated request inbox (`/admin/arco`) for access, rectification, cancellation, and opposition requests. Requests are session-scoped from accounts or recorded by staff for email/offline channels, carry 20+15 business-day anchors, enforce a state machine, and write audit rows. Account deletion is a 30-day, cancellable request that is blocked by open commerce and then anonymizes the account while preserving financial totals. Email ownership is proven with a single-use token before newsletter state is exported or the address is changed. A daily retention job defaults to dry-run, anonymizes financial records rather than deleting totals, and skips legally held entities. Legal-hold storage exists as a foundation; staff controls and retention enforcement are deferred to the retention phase. See ADR-043.
- **AI Digital Deliverables**: Structured JSON schema output generation (OpenAI + deterministic fallback), HTML/PDF rendering, and time-limited S3 presigned download URLs.
- **Internationalization (i18n)**: English (`en`) and Mexican Spanish (`es-MX`) with 100% key parity, ICU placeholder validation, and zero unreferenced namespaces.
- **Accessible Design & Compliance**: Semantic design tokens with unit-tested contrast (33 required pairs per preset per light/dark mode), an atom layer (`src/components/ui/`) with keyboard, focus, label, and ARIA rules, and shared admin/account/auth/legal/error surfaces; granular Cookie Consent banner/preferences modal; and 9 institutional/legal pages (`/about`, `/contact`, `/faq`, `/terms`, `/privacy`, `/cookies`, `/shipping`, `/refunds`, `/accessibility`). This is **not** a WCAG 2.2 AA conformance claim for the whole UI: token contrast and static palette checks do not replace a screen-level accessibility audit. Component a11y rules: `docs/specs/DESIGN-SYSTEM_SPEC.md` §4.6; status and gaps: [`DESIGN-SYSTEM-AUDIT.md`](docs/planning/DESIGN-SYSTEM-AUDIT.md).

---

## 🚀 Quick Start

### Service and tooling discovery (at issue start)

Planning an issue involving a test website, browser, PostgreSQL, email, object
storage, jobs, or external integrations? Start with the
[service map and sandbox toolchains](docs/guides/SANDBOX-TOOLCHAINS.md): it
lists startup, health checks, test commands, and fidelity limits. Prefer the
local Docker stack below or your existing real test services. The documented
sandbox binaries and limited stubs are a fallback when those methods are not
available, not equivalent release evidence. `npm run doctor` checks the Docker
stack; it does not certify the fallback services.

### 1. Prerequisites

- **Node.js**: v20.9.0 or higher
- **Docker & Docker Compose**: v2.20+

### 2. Start Local Infrastructure

```bash
docker compose up -d
```

Mapped ports:

- **PostgreSQL 16**: `localhost:5434` (`postgres://commerce:commerce@localhost:5434/commerce_bune`)
- **MinIO S3**: API `localhost:9002`, Console `http://localhost:9003` (`commerce` / `commerce-dev`)
- **Mailpit SMTP**: SMTP `localhost:1026`, Web UI `http://localhost:8026`

Local E2E uses a disposable `commerce_bune_test` database; `scripts/setup.sh` creates, migrates, and seeds it separately from the preserved development database. Playwright and the themed runner use that default, **not** `DATABASE_URL`. For an alternate disposable local DB, export `E2E_DATABASE_URL` in the shell before running the tests; setting it only in `.env.local` is not enough.

### 3. Run Migrations & Seed Data

```bash
# One-command path: starts infra, migrates/seeds the dev DB, and prepares
# the disposable E2E database (commerce_bune_test).
npm run setup

# Manual alternative: set the target explicitly. db:seed no longer defaults
# to a database, and migrations resolve DATABASE_URL_UNPOOLED first.
export DATABASE_URL=postgres://commerce:commerce@localhost:5434/commerce_bune
export DATABASE_URL_UNPOOLED="$DATABASE_URL"
npm run db:migrate
npm run db:seed
npm run db:seed:legal # explicit demo settings/legal drafts required for checkout
npx tsx scripts/seed.ts # storefront/E2E fixtures (collaborator, booking)

# The manual block only touches the development database. Run `npm run setup`
# once to create/migrate/seed the disposable `commerce_bune_test` database that
# `npm run test:e2e` uses (E2E_DATABASE_URL).
```

### Two commerce seeders, different fixtures

```bash
npm run db:seed          # integration fixtures: admin@commerce.local, classic-hoodie
npx tsx scripts/seed.ts  # storefront/E2E fixtures: admin@example.com, customer/collaborator,
                         # booking + digital products
```

Seeded baseline accounts:

- **Owner**: `owner@example.com` / `OwnerPassword123!`
- **Admin**: `admin@example.com` / `AdminPassword123!`
- **Collaborator**: `collaborator@example.com` / `CollaboratorPassword123!` (Dr. Alex Rivera, Mon–Fri 09:00–17:00 UTC)
- **Customer**: `customer@example.com` / `CustomerPassword123!`

The integration seeder (`npm run db:seed`) creates `owner@commerce.local` /
`OwnerPassword123!` alongside the admin and customer fixtures.

Seeded baseline catalog:

- **Physical Product**: `Minimalist Wool Hoodie` (`/en/products/minimalist-wool-hoodie`)
- **Booking Product**: `1-on-1 Architecture Consultation` (`/en/products/1-on-1-architecture-consultation`)

### 4. Start Development Server

```bash
npm run dev
```

Visit [http://localhost:3000/en](http://localhost:3000/en) for the storefront, [http://localhost:3000/en/account](http://localhost:3000/en/account) for the customer portal, or [http://localhost:3000/en/admin](http://localhost:3000/en/admin) for the admin/collaborator backoffice.

### 5. Headless API (optional)

The same domain services are exposed as a versioned JSON API for external storefronts and AI
agents:

```bash
curl -s http://localhost:3000/spec | head -c 200          # OpenAPI 3.1 contract
curl -s http://localhost:3000/spec/agent | head -n 20     # agent builder pack
```

- Auth: `Authorization: Bearer <sessionToken>` from `/api/v1/auth/login` (cookie optional).
- Carts: `X-Cart-Id` header; no third-party cookies required.
- CORS: set `CORS_ALLOWED_ORIGINS` to a comma-separated allowlist.
- API-only deployment: `HEADLESS_STOREFRONT_ONLY=true` (admin/login/API/spec stay; storefront 404s).
- Production: set `SPEC_PUBLIC_ENABLED=false` to require an admin token for `/spec*`.

Full guide: [`docs/guides/HEADLESS-API.md`](docs/guides/HEADLESS-API.md); decision record:
[ADR-031](docs/adr/ADR-031-headless-api-and-spec-contract.md).

---

## 🌐 Production deployment (Vercel + Neon)

- `DATABASE_URL` is the Neon **pooled** (`-pooler`) runtime endpoint.
- `DATABASE_URL_UNPOOLED` is the **direct** endpoint used by migrations, Drizzle Kit,
  and admin scripts. `DIRECT_DATABASE_URL` / `POSTGRES_URL_NON_POOLING` are accepted
  aliases.
- On Vercel the runtime client caps the pool at 1 connection and disables prepared
  statements for pooled URLs; the client is cached across warm invocations.
- `npm run db:migrate` resolves the direct URL; never run migrations from a Vercel build.
- Migrations are expand/contract and phase-annotated. Destructive changes ship only in a
  contract migration after the previous code is gone and a backup exists.
- `MAINTENANCE_MODE=true` provides a storefront 503 window while admin, health,
  readiness, and the spec stay reachable.

### Production releases

- Deploy only from a published `v*` GitHub Release or a manual dispatch of a tag/SHA
  reachable from `main`. A plain `main` push does not deploy.
- The exact SHA must have green check-runs for Full System Verification, Schema drift,
  Migration phase, and Migration rehearsal.
- The ordinary release backs up the database, applies **expand** migrations, deploys the
  exact SHA through the Vercel API only after insert-only legal seeding/readiness, runs smoke
  checks, and uploads a JSON/Markdown evidence record.
- Booking 0021 has a narrow application-first exception: the launcher allows only an
  existing DB with 0021 as its sole pending migration, skips all schema changes, deploys and
  smoke-tests the compatible SHA, then calls the protected contract workflow. Maintenance
  activation/deactivation remains an explicit operator action; the launcher verifies service
  restoration afterward.
- Other contract migrations run through the protected contract workflow after compatible
  code is live, maintenance mode is verified, and a backup exists.
- Auto-rollback is limited to schema-compatible releases; contract releases and database
  outages recover from the recorded backup.

Full policy and runbooks:
[`docs/guides/DATABASE-MIGRATIONS.md`](docs/guides/DATABASE-MIGRATIONS.md) and
[`docs/operations/OPERATIONS.md`](docs/operations/OPERATIONS.md).

### Deployment setup

A new target is configured from one file:

```bash
cp .env.production.example .env.production
npm run env:check        -- --file .env.production
npm run env:push:all     -- --file .env.production --apply
```

`npm run env:push:*` writes the runtime values to Vercel and the release/audit
copies to the GitHub `production` environment; it is dry-run by default and never
prints a value. `env:check` validates names and shape only. The apply-time
promotion guard (`env:push:* --apply`) requires an explicit
`EMAIL_ALLOW_MAILPIT_IN_PRODUCTION` value: `false` for a real storefront, `true`
only for authorized staging capture. Full Neon/Vercel/GitHub setup, the
environment matrix, preview isolation, and the verification checklist are in
[`docs/operations/DEPLOYMENT.md`](docs/operations/DEPLOYMENT.md).

### Roles and owner bootstrap (ISS-124)

Roles are `customer`, `collaborator`, `admin`, and `owner`. `owner` inherits every admin
capability plus `legal:manage` and `owners:manage`. Only an owner can assign or revoke owner,
the last active owner cannot be demoted, and every role change writes `admin_audit_log`.

First owner on Vercel (no terminal required):

1. Set `OWNER_SETUP_TOKEN` (32+ random bytes) and optionally `OWNER_SETUP_EMAIL`, then redeploy.
2. Register or sign in with the intended owner account.
3. Visit `/[locale]/owner-setup` and submit the token.
4. Remove `OWNER_SETUP_TOKEN` and redeploy; the route then returns 404.

Break-glass CLI with direct database access:

```bash
npx tsx scripts/promote-owner.ts owner@example.com --confirm
```

The CLI uses the direct/unpooled migration URL and never accepts a password.

### Setup wizard

`/[locale]/admin/setup` walks the owner through four resumable steps: claim
ownership (the flow above), read our software disclaimer, review the legal
editors, and go live. **Nothing in it blocks.** Going live shows what is still
unresolved — draft copy, missing identity fields, disabled jurisdiction packs —
records that you were shown it, and proceeds. Draft notices stay visible on the
storefront until you replace the draft copy.

You can stay in `demo` indefinitely, and you can return to `demo` after going
live. Enforcing a transition would not protect anyone: any gate can be
satisfied by pasting arbitrary text into the editors. See
`docs/operations/SETUP.md` and ISS-131 for the reasoning.

---

## Legal identity, owner review and consent (ISS-125/126)

Legal pages read versioned database content through the server-only legal bundle.
Migration `0007_legal_documents.sql` adds `legal_settings` (a constrained singleton),
`legal_documents` (unique key/pack/locale), and database-protected append-only
`legal_document_versions`. The bilingual `base` pack includes integral/simplified
privacy, terms, cookies, shipping, refunds and accessibility drafts.

```bash
npm run db:migrate
npm run db:seed:legal # direct URL; inserts missing settings/drafts only
```

This seeder is production-safe and idempotent: it does not create accounts, seed
commerce fixtures, overwrite owner edits or publish legal documents. Existing
demo seeders remain development-only. Draft/demo/fallback pages display a
prominent review warning. Live pages never expose an unpublished draft; they
retain a verified published snapshot or show a marked code fallback. A published
row without matching reviewed immutable history is never trusted: show a safe
snapshot/draft with an integrity warning and block new live checkout/release.

Legal identity is DB-backed, resolved server-side and passed to the footer as
public strings. Brand config is a **demo-only fallback**, not the production
legal authority. No public legal identity environment variables are introduced.
Code copy overrides live in `src/config/legal-overrides.ts`; UI labels remain in
`messages/*.json`. Content is rendered as escaped text, not raw HTML.

**Templates are not legal advice and require legal review.** Owners edit identity,
choose base/Mexico and demo/live mode, preview drafts, explicitly publish reviewed
immutable versions, archive/restore to draft, and inspect read-only history at `/{locale}/admin/settings/legal`.
`/{locale}/admin/compliance` shows the same checks as the direct-DB CLI. Other roles
are rejected server-side. Writes are audited, concurrency-checked and invalidate
`legal`; disabling Mexico retains its content. MX disclosures remain outside a
replaceable footer. Unknown settings/outages keep a visible unavailable-identity
block with pending values, never silently treating Mexico as disabled. Archive
boundaries are immutable; restoring a draft never revives withdrawn publication.

Migration `0008_legal_owner_consent.sql` adds settings revision/CAS and nullable
legacy order consent columns. Both checkout entry points require explicit terms
and privacy acceptance; API fields `acceptTerms` / `acceptPrivacy` must be true
(missing acceptance: 422). Server-resolved versions/time are stored on orders;
replays cannot overwrite them. Settled/pending replays use their original
acceptance even if legal readiness later fails; only a new order (including a
cancelled retry) resolves current readiness. Mandatory acceptance/input validation
still runs first. Policy links are separate from checkbox labels.
Demo IDs carry `demo:` and are not live consent.
Newsletter and contact consent are implemented (ISS-127, PR #166); the persist-first
contact inbox core ships with PR #177, and the remaining contact helpdesk work is
[#175](https://github.com/jtanori/com/issues/175).

```bash
npx tsx scripts/check-legal-compliance.ts --report reports/legal-compliance.md
```

Configure an explicit direct URL (`DATABASE_URL_UNPOOLED` preferred). Live missing
identity/drafts/unreviewed publications block; known demo warns. Unknown mode or
unavailable settings/DB fail closed, not as demo. Release audit, preflight and the
post-migration release step enforce this gate. Only pre-backup preflight may
record a deferral for an entirely absent legal schema when a verified applied
journal proves 0007 expand pending. Backup still precedes migrations/seed; the
strict post-migration gate decides before deploy. No manual provisioning bypass
is prescribed. All six legal routes/both locales are unconditional smoke checks.
No production setting is enabled by this implementation. Production acceptance
of unreviewed **known-demo** orders is an open product/legal decision; existing
nonblocking demo semantics have not silently changed. See the
[operator guide](docs/guides/LEGAL-COMPLIANCE.md) for review and bootstrap rules.
The owner authorized merging PR #72 unchanged and deferred the production guard
to ISS-131, which later merged into #57 and shipped in `v0.1.1` (its spec was
retired with the spec tree per ADR-037); the reasoning is in
[ADR-032](docs/adr/ADR-032-legal-data-model-owner-governance.md).

Details: [compliance domain](docs/domains/compliance.md),
[foundation evidence](reports/ISS-125-VERIFICATION.md),
[owner/consent/gate evidence](reports/ISS-126-VERIFICATION.md).

## 🧪 Verification Gates & Testing

We enforce an evidence-driven verification standard where claims are backed by executable proof:

```bash
# Run universal verification gatekeeper
bash scripts/verify.sh
```

Individual verification commands:

- **Static Typing**: `npm run typecheck`
- **Linting & Style**: `npm run lint`
- **Component Catalog**: `npm run catalog:check`
- **Design System**: `npm run audit:design-system -- --error` and `npm run theme:check`
- **Unit Tests**: `npm run test:unit`
- **Integration Tests**: `npm run test:integration`
- **Production Build**: `npm run build`
- **E2E Playwright Suite**: `npm run test:e2e`
- **Pack-free and Themed E2E**: `npm run test:e2e:theme:screens`
- **Production Release Audit**: `bash scripts/release-audit.sh` (verification + env/security/migration/debt/legal checks; writes `reports/release-audit.md`)

Storefront SEO & lead capture (ISS-114): runtime `sitemap.xml` / `robots.txt`
(`src/app/sitemap.ts`, `src/app/robots.ts`), Product+Offer+BreadcrumbList JSON-LD
on PDPs and ItemList JSON-LD on the catalog, locale-aware OG/Twitter/canonical
metadata via `generateMetadata`, and newsletter signup backed by the
`newsletter_subscribers` table (server action + honeypot + case-insensitive
dedupe; the email is never logged). Coverage: `tests/unit/seo.test.ts`,
`tests/integration/newsletter.test.ts`, `tests/e2e/seo-metadata.spec.ts`.
Metadata contract details: `docs/specs/PAGES_SPEC.md` §6.

---

## 📁 Repository Structure

```text
├── src/
│   ├── app/                      # Next.js 16 App Router (Localized routing /[locale])
│   │   ├── [locale]/             # Storefront, Catalog, PDP, Institutional, Account & Admin pages
│   │   ├── actions/              # Server Actions (commerce, auth, booking, deliverables, newsletter)
│   │   ├── api/                  # Webhooks, cron worker, and /api/v1 headless JSON API
│   │   └── spec/                 # OpenAPI 3.1 contract + Markdown agent builder pack
│   ├── components/               # Storefront, layout, cart drawer, PDP, booking & compliance UI
│   ├── config/                   # brand/policy/features/navigation/theme modules + headless.ts
│   ├── infrastructure/           # DB Client, Drizzle ORM Schema (source of truth), Migrations
│   ├── modules/                  # Isolated Domain Modules
│   │   ├── identity/             # Scrypt hashing, sessions, TOTP MFA
│   │   ├── auth/                 # Signed cookie sessions (HMAC, ISS-212) & owner-aware RBAC permissions
│   │   ├── compliance/           # Owner legal review, MX drafts, consent, readiness, safe seed
│   │   ├── catalog/              # Products (physical, digital, service, booking), variants, categories
│   │   ├── pricing/              # Integer minor-unit calculations & currency formatting
│   │   ├── inventory/            # Concurrency row-locking stock reservations
│   │   ├── cart/                 # Guest cookies & authenticated cart merging
│   │   ├── orders/               # Immutable snapshots & status state machine
│   │   ├── collaborators/        # Specialist profiles & operational-only order/session queries
│   │   ├── booking/              # Weekly slot engine, slot locking, state machine, Jitsi, reminders
│   │   ├── payments/             # Stripe, Conekta & Test adapters, webhooks
│   │   ├── storage/              # S3/MinIO presigned object storage
│   │   ├── email/                # Transport resolver (ISS-211) + Resend / Mailpit HTTP senders
│   │   ├── jobs/                 # SKIP LOCKED durable PostgreSQL queue & worker
│   │   ├── ai-deliverables/      # Zod structured generation, rendering, PDFs
│   │   ├── seo/                  # Site URL, JSON-LD builders, page metadata (sitemap/robots helpers)
│   │   └── marketing/            # Newsletter email normalization (lead capture)
│   ├── providers/                # Client providers (CartProvider, CookieConsentProvider)
│   ├── themes/                   # Token presets, CSS generator/artifact, slot/screen registries and packs
│   └── i18n/                     # next-intl configuration & request handler
├── messages/                     # Translation catalogs (en.json, es-MX.json)
├── docs/                         # Architecture, ADRs, specs, integration guides & AI agent prompts
├── scripts/                      # Seeders, CLI importers, admin creator, verification gates
├── tests/
│   ├── unit/                     # Pricing, slots, state machine, permissions, themes, i18n parity, SEO builders
│   ├── integration/              # Live DB, MinIO, Mailpit, booking engine, collaborators, payments, jobs, newsletter
│   └── e2e/                      # Playwright storefront, checkout, inventory, booking & auth journeys, SEO metadata
└── reports/                      # Machine-generated release verification records
```

---

## 🛠 Everyday Commands

| Command                                         | Purpose                                                                      |
| ----------------------------------------------- | ---------------------------------------------------------------------------- |
| `npm run dev`                                   | Start the Next.js development server                                         |
| `npm run build`                                 | Run production build                                                         |
| `npm run verify`                                | Run full verification suite; writes an evidence report to `reports/`         |
| `npm run doctor`                                | Diagnose local environment & container readiness                             |
| `npm run env:check`                             | Validate `.env.production` against the deployment manifest (names only)      |
| `npm run env:push:all`                          | Dry-run promotion to Vercel + GitHub; add `-- --apply` to write              |
| `npm run env:push:vercel`                       | Promote only the Vercel runtime values                                       |
| `npm run env:push:github`                       | Promote only the GitHub `production` values                                  |
| `npm run typecheck`                             | Static TypeScript gate (`tsc --noEmit`)                                      |
| `npm run lint`                                  | ESLint gate                                                                  |
| `npm run test:unit`                             | Unit tests (pricing, booking slots, state machine, theming, i18n parity)     |
| `npm run test:integration`                      | Integration tests against live PostgreSQL, MinIO & Mailpit containers        |
| `npm run test:e2e`                              | Playwright E2E suite (headless Chromium)                                     |
| `npm run db:generate`                           | Generate a Drizzle SQL migration from `src/infrastructure/db/schema.ts`      |
| `npm run db:migrate`                            | Apply pending database migrations                                            |
| `npm run db:seed`                               | Apply idempotent development seeds                                           |
| `npm run db:seed:clean`                         | Truncate and re-seed database cleanly (`scripts/seed.ts --clean`)            |
| `npm run privacy:retention -- --dry-run`        | Count due retention rows; add `--enforce` only after owner sign-off          |
| `npm run db:studio`                             | Open Drizzle Studio                                                          |
| `npm run admin:create -- <email> [pass] [role]` | Create or promote an `admin` or `collaborator` user via CLI                  |
| `npm run theme:import -- <path>`                | Validate a `ThemePack` (tokens + slot overrides); does not add CSS by itself |
| `npm run theme:css`                             | Regenerate the checked-in allowlisted theme CSS                              |
| `npm run theme:check`                           | Check that generated theme CSS matches presets and size budget               |
| `npm run screens:import -- <path>`              | Validate a custom `CommerceScreensPack` (full-screen overrides)              |

---

## 🐳 Local Services

| Service                | URL / Address                          | Credentials                                              |
| ---------------------- | -------------------------------------- | -------------------------------------------------------- |
| PostgreSQL 16          | `localhost:5434`                       | user `commerce`, password `commerce`, db `commerce_bune` |
| Mailpit (SMTP capture) | `http://localhost:8026` (SMTP `:1026`) | -                                                        |
| MinIO (S3-compatible)  | `http://localhost:9003` (API `:9002`)  | `commerce` / `commerce-dev`                              |

`docker-compose.yml` creates `commerce` and `commerce-deliverables`, configures `MINIO_API_CORS_ALLOW_ORIGIN` for `http://localhost:3000` / `http://127.0.0.1:3000`, and runs `minio-init` to apply the `imports/` lifecycle expiration rule (`docker/minio/lifecycle.json`; or run `npx tsx scripts/storage/init-imports-lifecycle.ts`).

Local ports are deliberately offset from defaults (`5434`, `1026/8026`, `9002/9003`) so this project can coexist with other local Docker stacks. If you change them, update `docker-compose.yml`, `.env.example` (and `.env.local`), and `scripts/doctor.sh` together.

Emails sent locally are captured by Mailpit — nothing leaves your machine. In production the transport is Resend and the release gate refuses to deploy without a delivering provider, a nonblank `EMAIL_FROM`, `CONTACT_EMAIL`, and `UNSUBSCRIBE_SECRET`; sender verification must be checked separately (ISS-127, ADR-036;

see [docs/guides/EMAIL-PROVIDERS.md](docs/guides/EMAIL-PROVIDERS.md)).

The **newsletter** stores consent with every signup and unsubscribes through a signed, stateless link (`/[locale]/unsubscribe`) that only mutates on POST, so a mail scanner following the link cannot opt anyone out. The **contact form** persists the enquiry before notifying the store, records the visitor's privacy acceptance, sends a best-effort acknowledgement, and is rate limited per IP/address through a database-backed counter shared with the newsletter. See [docs/domains/communications.md](docs/domains/communications.md).

Payment keys and the optional LLM module are intentionally not configured by default; the application reports them as `not_configured` rather than pretending they work.

---

## 📚 Documentation & AI Prompt Map

| Path                                                            | Contents                                                                                          |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `docs/product/`                                                 | Product contract: scope, invariants, exclusions                                                   |
| `docs/architecture/`                                            | Architecture, domain map, integration registry                                                    |
| `docs/adr/`                                                     | Architecture Decision Records (including ADR-003 & ADR-029 schema rules)                          |
| `docs/domains/`                                                 | Per-domain specifications                                                                         |
| `docs/specs/DESIGN-SYSTEM_SPEC.md`                              | Authoritative token/component/surface standard and governance gates                               |
| `docs/specs/THEMING_SPEC.md`                                    | 3-Layer Theming, CSS tokens, runtime, and the shipped screen/slot status                          |
| `docs/specs/PAGES_SPEC.md`                                      | Storefront, Catalog, PDP, Portal & Institutional page contracts                                   |
| `docs/specs/ADMIN_SPEC.md`                                      | Admin portal access matrix + ISS-117 commerce screens (orders, products, Prompts tab)             |
| `docs/specs/COMPONENT-CATALOG.md`                               | Generated inventory of existing components by layer (atom/molecule/organism/surface)              |
| `docs/guides/INTEGRATION_GUIDE.md`                              | Step-by-step guide for rebranding or embedding Commerce Starter                                   |
| `docs/guides/FORK-TO-PRODUCTION.md`                             | End-to-end fork runbook: repo, Vercel, domain, production secrets, first release, theme, upstream |
| `docs/guides/FORK-SETUP-AGENT-HANDOFF.md`                       | Delegated agent brief for fork setup, repo/Vercel config, secrets, and the first rehearsal deploy |
| `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md`                     | Start here for any UI change: architecture, component catalog, recipes, no-duplicate protocol     |
| `docs/guides/THEME-REFERENCE-WORKFLOW.md`                       | Repeatable workflow from visual reference through token extraction, implementation, and sign-off  |
| `docs/templates/THEME-VISUAL-SPEC-TEMPLATE.md`                  | Reusable visual evidence, token, responsive, asset, and comparison handoff template               |
| `docs/guides/STARTER-UPGRADES.md`                               | Downstream upgrade workflow: upstream remote, tagged merges, migration caveat, rollback           |
| `docs/guides/HEADLESS-API.md`                                   | Versioned `/api/v1`, Bearer/`X-Cart-Id` contracts, CORS, `/spec`, API-only mode                   |
| `docs/guides/DATABASE-MIGRATIONS.md`                            | Pooled/direct URLs, expand/contract, phase annotations, maintenance mode                          |
| `docs/guides/LLM-PROVIDERS.md`                                  | OpenAI-compatible provider presets, fallback chain, ISS-157 cost caps and prompt-injection guards |
| `docs/prompts/STEP_1_GENERATE_COMMERCE_SCREENS_PROMPT.md`       | Agent Prompt #1: Extract style & generate compatible screens inside an existing project           |
| `docs/prompts/STEP_2_INTEGRATE_WITH_COMMERCE_STARTER_PROMPT.md` | Agent Prompt #2: Wire generated screens into Commerce Starter                                     |
| `docs/prompts/THEME_EXTRACTION_PROMPT.md`                       | Agent Prompt: Extract a visual reference into an approved spec and token/slot `ThemePack`         |
| `docs/prompts/THEME_IMPORT_PROMPT.md`                           | Agent Prompt: Import & activate a `ThemePack` in Commerce Starter                                 |
| `docs/prompts/COMPONENT_BUILD_PROMPT.md`                        | Agent Prompt: Add/change a UI component under the design-system contract                          |
| `docs/prompts/DESIGN_SYSTEM_AUDIT_PROMPT.md`                    | Agent Prompt: Re-run the design-system audit (AUDIT-PROCEDURE §1.7)                               |
| `docs/planning/DESIGN-SYSTEM-AUDIT.md`                          | DS-* findings, severity, roadmap, and dated implementation addenda                                |
| `docs/planning/AUDIT-PROCEDURE.md`                              | How every audit runs (design-system audit = §1.7)                                                 |
| `docs/planning/`                                                | Development plan, milestones, epics, issues, baseline                                             |
| `docs/agent-workflow/`                                          | Agent operating procedure and verification standards                                              |
| `docs/security/`, `docs/guides/`, `docs/operations/`            | Security, integration/testing, and operations guides                                              |
| `reports/`                                                      | Machine-generated verification evidence reports                                                   |

---

## ✅ Status

Verified through **Batch 19** (`typecheck`, `lint`, unit suites including booking slots/state-machine/theming/screen-registry/i18n parity, live container integration suites including booking engine & collaborator privacy, production build, and Playwright E2E journeys).

- Verification summary: `reports/FINAL_RELEASE_REPORT.md`
- Current plan: `docs/planning/PLAN.md`
- Current baseline: `docs/planning/BASELINE.md`

_Never trust a claim without evidence._

## Sessions

Authentication uses DB-backed session tokens stored in the `commerce_session_user` cookie (30-day TTL, rotated on login, inactive users rejected). Administrators with `users:manage` can revoke a user's sessions or all sessions from the users page; both operations are audited. Revocation is serialized against containment and revalidates the presented session, current role, active state, and expiry inside the transaction; stale actions fail closed without a success audit. Rejected credentials generate a bounded per-reason security signal, not a count of attempts. See `docs/security/SECURITY.md` for limits and `docs/specs/ADMIN_SPEC.md` for the admin access matrix.

Database security: the read-only [runtime role inventory](docs/security/DATABASE-ROLE-INVENTORY.md) provides partial checks, not a production-security or TLS identity certification.

Audit-log mutation guards are staged as contract migration `0013` and are not
an authorization to deploy them. See [ADR-042](docs/adr/ADR-042-scoped-rls-and-audit-guards.md)
for role, retention and rollback prerequisites. Customer RLS context plumbing is
not connected to application queries and no application RLS policies are enabled.

Data-subject rights (ISS-163): account export, the ARCO inbox, the account-deletion
lifecycle, verified email changes, and staff-mediated correction of contact data on
open orders/bookings. Migration `0017` stores the corrected target id and changed
field keys on the privacy request, never the personal values. Legal holds are
enforced by retention. `RETENTION_MODE` stays `dry_run`, and audit-row purging
requires `RETENTION_AUDIT_PURGE=1` plus `--purge-audit` with the elevated direct
credential.

Production preflight requires separate runtime/migration database usernames and
verified-TLS URL settings. The GitHub audit copy `PROD_DATABASE_URL` must match
the runtime principal, not the direct migration credential; see the deployment
guide before changing existing protected secrets.
