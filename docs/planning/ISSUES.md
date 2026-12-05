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
| **ISS-156** | EPC-13 | Postgres Row-Level Security | RLS forced on orders/bookings/deliverables/carts/sessions + cross-tenant integration tests | Integration (Real DB) |
| **ISS-157** | EPC-13 | LLM Cost Controls & Prompt-Injection Hardening | Per-order/daily budgets, `max_tokens`, rate limit, cost attribution, delimited customer notes | Unit + Integration |
| **ISS-158** | EPC-13 | Observability: Logging, Errors, Uptime | JSON logger + `x-request-id`, error tracker, `/api/ready` component detail + alerts | Unit + Operational |
| **ISS-159** | EPC-13 | Restore & Rollback Drills | `restore.ts`, rollback drill evidence, N-1 compatibility, release-gate check | Operational Drill |
| **ISS-160** | EPC-13 | Dependency Advisory Remediation | zod 4 / drizzle 0.45 / next 16 / next-intl upgrades; `npm audit --omit=dev` clean | CI (all gates) |
| **ISS-161** | EPC-13 | Nonce CSP & Asset Origins | Remove `unsafe-inline`/`unsafe-eval`, enumerate img/connect hosts | E2E + Manual |
| **ISS-162** | EPC-13 | CDN/Caching Strategy & ISR | Timed + tag revalidation, immutable static assets, image optimization | Integration + Manual |
| **ISS-163** | EPC-13 | Data-Subject Rights (ARCO) | Export, deletion + grace, rectification inbox, retention schedule | Integration + E2E |
| **ISS-164** | EPC-13 | Incident Readiness | Severity model, runbook, status page, on-call, post-incident template | Operational Drill |
| **ISS-165** | EPC-13 | Release-Evidence Hygiene | ANSI-free, provenance-headed, credential-URL-checked evidence; CI Gate 7 | CI gate + Doc |
| **ISS-166** | EPC-13 | Issue-State Reconciliation | Dry-run/apply state sync; closes Done only, never Verification | Unit + Manual |
| **ISS-167** | EPC-12 | Contact Inbox Persistence (ISS-127 C) | Persist-first contact inbox, real errors, honeypot, Reply-To | Integration + E2E |
| **ISS-131** | EPC-12 | Production Legal-Mode Guard & Bootstrap | Production-mode requirement reusing `isProductionClassified` + audited demo acknowledgement + first-owner bootstrap path; new orders only | Integration + E2E + Workflow |

> **Audit-derived issue numbering (final, re-planned 2026-12-05).**
> `ISS-131` is taken by the legal-mode guard (PR #72), `ISS-156`…`ISS-167` are
> taken by `GLOBAL-AUDIT.md` §14/§17 + the batch plan. The page-audit blocks
> therefore start above them and never reuse a number:
>
> | Block | Range | Source |
> |---|---|---|
> | Global audit (created) | `ISS-156`…`ISS-167` | `GLOBAL-AUDIT.md` §14, §17 |
> | Dashboard remediation | **`ISS-170`…`ISS-179`** | `DASHBOARD-AUDIT.md` §14 |
> | Account remediation | **`ISS-180`…`ISS-189`** | `ACCOUNT-AUDIT.md` §10 |
> | Storefront remediation | **`ISS-190`…`ISS-199`** | `STOREFRONT-AUDIT.md` §7 |
> | Unallocated | `ISS-200+` | new findings |
>
> Stable references remain the in-document IDs (`C-01`, `U-C01`, `F-C01`,
> `G-###`). The `ISS-` number is only the tracker handle — quote the document
> ID in commits and PRs so a renumber never breaks a cross-reference.
> `scripts/sync-issue-state.ts` enforces one spec file per `ISS-` number.
