# Issue Registry & Acceptance Criteria

| Issue ID | Epic | Title | Acceptance Criteria | Verification Level |
|---|---|---|---|---|
| **ADR-001..028** | EPC-01 | Architecture Decision Records | 28 ADRs documented with context, rationale, consequences | Static / Doc |
| **WF-01** | EPC-01 | Workflow Standards & Templates | Verification, Evidence, Issue standards created | Static / Doc |
| **DB-01** | EPC-02 | Drizzle Client & Config | PostgreSQL connection pool with retry & timeout logic | Integration (Real DB) |
| **DB-02** | EPC-02 | Core Schema & Migrations | Users, Products, Orders, Carts, Payments DDL defined | Integration (Real DB) |
| **DB-03** | EPC-02 | Idempotent Seed Script | Seed demo products, admin user, test categories | Integration (Real DB) |
| **AUTH-01** | EPC-03 | Better Auth Core Setup | Email/password registration, login, secure cookies | Integration |
| **AUTH-02** | EPC-03 | RBAC & Route Protection | Admin vs Customer role boundaries enforced server-side | Integration |
| **AUTH-03** | EPC-03 | Administrative MFA | TOTP/MFA challenge required for admin access | Integration |
| **CAT-01** | EPC-04 | Product & Variant Schema | Category-agnostic schema with JSON attributes | Integration |
| **PRC-01** | EPC-04 | Pricing Calculation Engine | Pure integer minor unit totals, tax, discount math | Unit |
| **INV-01** | EPC-04 | Concurrency-Safe Stock | Atomic stock decrement using row-level locking | Integration (Stress) |
| **CRT-01** | EPC-04 | Guest & User Cart Module | Cookie guest cart, DB user cart, login cart merge | Integration |
| **CHK-01** | EPC-05 | Idempotent Checkout Flow | Server-authoritative checkout with idempotency key | Integration |
| **ORD-01** | EPC-05 | Immutable Order Creation | Order line items freeze price, title, SKU at purchase | Integration |
| **PAY-01** | EPC-06 | Payment Adapter Interface | Unified adapter interface for checkout intents | Unit |
| **PAY-02** | EPC-06 | Stripe Provider Adapter | Stripe checkout session creation & webhook verification | Integration (Sandbox) |
| **PAY-03** | EPC-06 | Conekta Provider Adapter | Conekta order creation & webhook verification | Integration (Sandbox) |
| **PAY-04** | EPC-06 | Webhook Idempotency Ledger | `processed_events` table prevents replay attacks | Integration |
| **UI-01** | EPC-07 | Design System Tokens | Accessible color tokens, typography scale, focus styles | Static / Unit |
| **UI-02** | EPC-07 | Storefront Core Pages | Home, Catalog, Product Detail, Cart, Checkout UI | E2E |
| **I18N-01** | EPC-07 | Locale Routing & Catalogs | Full `en` and `es-MX` translation coverage | Unit |
| **ADM-01** | EPC-08 | Admin Dashboard & Orders | Protected admin view for managing products & orders | Integration |
| **NOTIF-01** | EPC-08 | Email Notification Adapter | Transactional email dispatch via Mailpit SMTP | Integration (Mailpit) |
| **DELIV-01** | EPC-09 | AI Deliverables JSON Contract | Input/output JSON schema validation using Zod | Unit |
| **DELIV-02** | EPC-09 | Async Deliverable Job Engine | Durable queue processing with status lifecycle | Integration |
| **E2E-01** | EPC-09 | Playwright E2E Test Suite | Full guest/user purchase & admin lifecycle tests | E2E |
| **SEC-01** | EPC-09 | Security Audit & Triage | Dependency audit resolution (`SEC-001`) & header audit | Security Gate |
