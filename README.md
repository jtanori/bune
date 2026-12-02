# Production-Ready Single-Store Commerce Starter

A modular monolith e-commerce starter built on **Next.js 15 (App Router)**, **React 19**, **TypeScript**, **PostgreSQL 16**, **Drizzle ORM**, **Stripe & Conekta**, **next-intl**, **MinIO/S3 Storage**, and **Durable Async Jobs**.

---

## 🏛 Architecture & Engineering Standards

- **Deployment**: Single-store per deployment, Vercel-ready, containerized local infrastructure.
- **Strict Integer Minor-Unit Pricing**: All amounts represented as `priceInCents` (integer). Zero floating-point rounding errors.
- **Concurrency-Safe Inventory**: Pessimistic row locking (`SELECT FOR UPDATE`) with deterministically sorted variant IDs to guarantee deadlock-free stock reservations.
- **Idempotent Checkout**: Point-in-time immutable order and address snapshots with unique idempotency keys.
- **Multi-Provider Payments**: Factory-pattern payment adapters for Stripe Checkout, Conekta (OXXO cash vouchers + cards), and Instant Test Provider with webhook deduplication ledger (`processed_webhook_events`).
- **Durable Async Background Queue**: PostgreSQL-backed job queue leveraging `SELECT FOR UPDATE SKIP LOCKED` for concurrent workers with exponential retry backoff.
- **AI Digital Deliverables**: Structured JSON schema output generation (OpenAI + deterministic fallback), HTML/PDF rendering, and time-limited S3 presigned download URLs.
- **Internationalization (i18n)**: English (`en`) and Mexican Spanish (`es-MX`) with 100% key parity, ICU placeholder validation, and zero unreferenced namespaces.
- **Accessible Design**: Semantic design tokens built on Tailwind CSS complying with WCAG 2.2 AA.

---

## 🚀 Quick Start

### 1. Prerequisites
- **Node.js**: v20.x or higher
- **Docker & Docker Compose**: v2.20+

### 2. Start Local Infrastructure
~~~bash
docker compose up -d
~~~

Mapped ports:
- **PostgreSQL 16**: `localhost:5433` (`postgres://commerce:commerce@localhost:5433/commerce`)
- **MinIO S3**: API `localhost:9002`, Console `http://localhost:9003` (`commerce` / `commerce-dev`)
- **Mailpit SMTP**: SMTP `localhost:1026`, Web UI `http://localhost:8026`

### 3. Run Migrations & Seed Data
~~~bash
npm run db:migrate
npm run db:seed
npx tsx scripts/seed.ts
~~~

Seeded baseline accounts:
- **Admin**: `admin@example.com` / `AdminPassword123!`
- **Customer**: `customer@example.com` / `CustomerPassword123!`

### 4. Start Development Server
~~~bash
npm run dev
~~~
Visit [http://localhost:3000/en](http://localhost:3000/en) for the storefront or [http://localhost:3000/en/admin](http://localhost:3000/en/admin) for the backoffice.

---

## 🧪 Verification Gates & Testing

We enforce an evidence-driven verification standard where claims are backed by executable proof:

~~~bash
# Run universal verification gatekeeper
bash scripts/verify.sh
~~~

Individual verification commands:
- **Static Typing**: `npm run typecheck`
- **Linting & Style**: `npm run lint`
- **Unit Tests**: `npm run test:unit`
- **Integration Tests (Live Containers)**: `npm run test:integration`
- **E2E Playwright Suite**: `npm run test:e2e`
- **Production Build**: `npm run build`

---

## 📁 Repository Structure

~~~text
├── src/
│   ├── app/                      # Next.js 15 App Router (Localized routing /[locale])
│   │   ├── [locale]/             # Storefront & Admin UI pages
│   │   ├── actions/              # Server Actions (commerce, auth, deliverables)
│   │   └── api/                  # Webhook & cron background job endpoints
│   ├── infrastructure/           # DB Client, Drizzle ORM Schema, Migrations
│   ├── modules/                  # Isolated Domain Modules
│   │   ├── identity/             # Scrypt hashing, sessions, TOTP MFA
│   │   ├── auth/                 # Cookie session resolution (getCurrentUser)
│   │   ├── catalog/              # Products, variants, categories
│   │   ├── pricing/              # Integer calculations & currency formatting
│   │   ├── inventory/            # Concurrency row-locking reservations
│   │   ├── cart/                 # Guest cookies & authenticated cart merging
│   │   ├── orders/               # Immutable snapshots & status state machine
│   │   ├── payments/             # Stripe, Conekta & Test adapters, webhooks
│   │   ├── storage/              # S3/MinIO presigned object storage
│   │   ├── email/                # Nodemailer + Mailpit transactional SMTP
│   │   ├── jobs/                 # SKIP LOCKED durable PostgreSQL queue & worker
│   │   └── ai-deliverables/      # Zod structured generation, rendering, PDFs
│   └── i18n/                     # next-intl configuration & request handler
├── messages/                     # Translation catalogs (en.json, es-MX.json)
├── scripts/                      # Seeders, verification gates, git initialization
├── tests/
│   ├── unit/                     # Domain pricing, email MIME, i18n parity
│   ├── integration/              # Live DB, MinIO, Mailpit, payments, jobs
│   └── e2e/                      # Playwright storefront, auth, admin workflows
└── reports/                      # Machine-generated release verification records
~~~

---

## Everyday commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run verify` | Verification suite; writes an evidence report to `reports/` |
| `npm run doctor` | Diagnose the local environment |
| `npm run typecheck` | Static type gate |
| `npm run lint` | Lint gate |
| `npm run test:unit` | Unit tests (includes i18n catalog parity) |
| `npm run test:integration` | Integration tests against live containers |
| `npm run test:e2e` | Playwright E2E (headless Chromium) |
| `npm run db:generate` | Generate a migration from `schema.ts` |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:seed` | Apply development seeds |
| `npm run db:studio` | Open Drizzle Studio |

---

## Local services

| Service | URL / address | Credentials |
| --- | --- | --- |
| PostgreSQL 16 | `localhost:5433` | user `commerce`, password `commerce`, db `commerce` |
| Mailpit (SMTP capture) | `http://localhost:8026` (SMTP `:1026`) | - |
| MinIO (S3-compatible) | `http://localhost:9003` (API `:9002`) | `commerce` / `commerce-dev` |

Local ports are deliberately not the defaults (5433, 1026/8026, 9002/9003) so this project can
coexist with other local Docker stacks. If you change them, update `docker-compose.yml`,
`.env.example` (and `.env.local`) and `scripts/doctor.sh` together.

Emails sent locally are captured by Mailpit — nothing leaves your machine. Payment keys and the
optional LLM module are intentionally not configured by default; the application reports them as
`not_configured` rather than pretending they work.

---

## Documentation map

| Path | Contents |
| --- | --- |
| `docs/product/` | Product contract: scope, invariants, exclusions |
| `docs/architecture/` | Architecture, domain map, integration registry |
| `docs/adr/` | Architecture decision records |
| `docs/domains/` | Per-domain specifications |
| `docs/planning/` | Development plan, milestones, epics, issues, baseline |
| `docs/agent-workflow/` | Agent operating procedure and standards |
| `docs/design-system/`, `docs/screens/` | Design system and screen specs |
| `docs/security/`, `docs/testing/`, `docs/operations/` | Security, testing, ops guides |
| `reports/` | Generated verification evidence |

---

## Status

Verified through Batch 12: `typecheck`, `lint`, 8 unit suites (19 tests), 17 integration suites
(32 tests), the production build, and 4 Playwright E2E journeys (storefront, customer auth, admin
auth + guard) all pass. Verification summary: `reports/FINAL_RELEASE_REPORT.md`.

Current plan: `docs/planning/PLAN.md`. Current baseline: `docs/planning/BASELINE.md`.
Never trust a claim without evidence.
