# Architecture Guide
**Pattern:** Modular Monolith  
**Runtime:** Node.js >= 20 / Next.js 15 (App Router)  
**Database:** PostgreSQL 16 (Local Docker / Neon in production)  
**ORM:** Drizzle ORM

---

## 1. Monolith Organization & Domain Isolation

The application codebase is organized into distinct domain modules under `src/modules/` and shared infrastructure under `src/infrastructure/`.

~~~
src/
├── app/                      # Next.js App Router (Routes, Pages, APIs)
├── design-system/            # Reusable UI tokens, components, layouts
├── i18n/                     # Internationalization config & navigation
├── infrastructure/           # Low-level technical adapters
│   ├── config/               # Validated environment schemas
│   ├── db/                   # Drizzle client, connection pooling, migrations
│   ├── email/                # Transactional email adapter (SMTP/Mailpit/Resend)
│   ├── jobs/                 # Asynchronous durable job runner
│   ├── observability/        # Structured logging & request correlation
│   └── storage/              # Object storage adapter (S3/MinIO)
└── modules/                  # Isolated Domain Modules
    ├── authorization/        # RBAC and permission guards
    ├── cart/                 # Guest/user cart management
    ├── catalog/              # Products, categories, variants
    ├── checkout/             # Checkout orchestration & validation
    ├── content/              # Informational & legal pages
    ├── customers/            # Profiles, addresses
    ├── fulfillment/          # Physical shipping & digital dispatch
    ├── generated-deliverables/# Optional AI deliverable engine
    ├── identity/             # Better Auth integration & sessions
    ├── inventory/            # Concurrency-safe stock management
    ├── notifications/        # Domain notification dispatch
    ├── orders/               # Immutable order records & state machine
    ├── payments/             # Stripe & Conekta adapters + webhook ledger
    ├── pricing/              # Financial calculation engine (minor units)
    ├── seo/                  # Metadata & JSON-LD generators
    └── store-config/         # Core store settings & localization
~~~

---

## 2. Architectural Rules of Engagement
1. **Domain Boundary Law:** A domain module may import another domain module's public API (`index.ts`), but MUST NEVER import internal database schemas or internal helpers of another domain.
2. **Database Schema Co-location:** Each module owns its table definitions. Cross-domain queries must join through documented relations or domain service queries.
3. **Data Access via Drizzle ORM:** Raw SQL is restricted to complex transactional operations requiring row locking (`SELECT FOR UPDATE`).
4. **Fail-Closed Security:** Routes and server actions are private by default; public endpoints must be explicitly declared.
