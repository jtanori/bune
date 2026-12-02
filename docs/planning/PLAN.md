# Master Implementation & Engineering Plan
**Version:** 0.1.0  
**Specification Reference:** Commerce Starter & Agent Engineering Standard (v0.1)

---

## 1. Executive Summary & Specification Analysis
This plan defines the architectural, engineering, and verification path to build the **Commerce Starter**: a reusable, production-ready, single-store e-commerce foundation designed for AI coding agents and human engineers.

### Core Tenet: Evidence Over Assertions
An agent claiming a feature is implemented is not evidence. A mock test passing is not evidence that real database constraints, auth sessions, payments, or object storage work. Every feature must progress through explicit implementation states with reproducible evidence records.

---

## 2. Requirements Inventory & Classification

| ID | Domain / Capability | Classification | Verification Standard |
|---|---|---|---|
| REQ-01 | Store Configuration & Identity | Core | Unit + DB integration |
| REQ-02 | Category-Independent Catalog | Core | Integration (real PostgreSQL) |
| REQ-03 | Server-Authoritative Pricing (Minor units) | Core | Unit + Integration |
| REQ-04 | Concurrency-Safe Inventory Tracking | Core | Integration (concurrency tests) |
| REQ-05 | Guest & Authenticated Cart (Merging) | Core | Integration + Session tests |
| REQ-06 | Idempotent Checkout Flow | Core | Integration + E2E |
| REQ-07 | Immutable Order Snapshots | Core | Integration (DB immutability) |
| REQ-08 | Payment Adapters (Stripe, Conekta) | Core / Operational | Sandbox integration + Webhook signatures |
| REQ-09 | Identity, RBAC & Admin MFA (Better Auth) | Core / Operational | Integration (Real session/cookie tests) |
| REQ-10 | Transactional Notifications (Email adapter) | Core / Operational | Real SMTP (Mailpit integration) |
| REQ-11 | Protected Admin Area | Core | Integration + Authorization gates |
| REQ-12 | Design System & Storefront Screens | Core | WCAG 2.2 AA + Responsive tests |
| REQ-13 | Internationalization (en, es-MX) | Core | Unit + Missing-key audit |
| REQ-14 | Operational Readiness (Health/Ready/Logs) | Operational | Live endpoint verification |
| REQ-15 | Automated Testing & Evidence Reports | Operational | Pipeline gates + verification dashboard |
| REQ-16 | Optional AI-Generated Deliverables | Optional Module | Contract validation + Async job tests |

---

## 3. Ambiguity & Conflict Register

| Item | Ambiguity / Decision | Resolution | Status |
|---|---|---|---|
| AMB-01 | Managed vs Self-Managed Better Auth | Evaluate self-managed Better Auth on Neon/PostgreSQL to guarantee full role control, administrative MFA, and zero third-party auth lock-in. | Resolved (Self-managed baseline) |
| AMB-02 | Monies & Currency Handling | Zero floating-point math. Integer minor units (e.g., cents) with explicit ISO-4217 currency codes. | Resolved |
| AMB-03 | Payment Success Authority | Browser redirect to success page is NEVER trusted. Order marked paid ONLY upon verified provider webhook receipt. | Resolved |
| AMB-04 | Background Job Processing on Vercel | Decouple job interface; support transactional outbox / serverless-compatible worker patterns. | Resolved |
| AMB-05 | Local Service Port Remap | Remapped db to 5433, mailpit to 1026/8026, minio to 9002/9003 to prevent conflict with local databases. | Resolved & Verified |

---

## 4. Risk Register & Mitigations

| Risk ID | Description | Impact | Mitigation Strategy |
|---|---|---|---|
| RSK-01 | Inventory overselling under race conditions | High | PostgreSQL `FOR UPDATE` row locks and transactional decrement checks. |
| RSK-02 | Webhook replay attacks or duplicate processing | High | Webhook event signature validation + idempotent event ledger table (`processed_events`). |
| RSK-03 | Dependency vulnerabilities | Medium | Baseline security audit captured (`SEC-001`). Controlled updates without blind `--force` breakage. |
| RSK-04 | Silent integration failure | High | Strict 3-state reporting: `ok`, `fail`, `not_configured`. Never silently mock external services. |

---

## 5. Dependency Graph & Execution Strategy

~~~
[M0: Foundation & ADRs] 
       │
       ▼
[M1: Database & Migrations] 
       │
       ▼
[M2: Identity, RBAC & Auth]
       │
       ▼
[M3: Catalog, Pricing & Inventory]
       │
       ▼
[M4: Cart, Checkout & Orders]
       │
       ▼
[M5: Payment Adapters & Webhooks]
       │
       ▼
[M6: Storefront UI, Design System & i18n]
       │
       ▼
[M7: Admin Area & Notifications]
       │
       ▼
[M8: Operational Hardening, Optional AI Module & Final Handoff]
~~~

---

## 6. Release Gates & Completion Criteria

A release or milestone cannot pass if:
1. `typecheck`, `lint`, or `test:unit` fail.
2. Real PostgreSQL integration tests fail.
3. Unverified mocks are used to substitute required infrastructure.
4. Unresolved critical security vulnerabilities remain.
5. Verification report contains `FAILED` items or unacknowledged `BLOCKED` items.
