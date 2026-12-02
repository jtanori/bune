# Milestones Breakdown (M0 – M8)

| Milestone | Title | Delivery Objective | Verification Gate |
|---|---|---|---|
| **M0** | Architecture, ADRs & Agent Workflow | Foundational ADRs accepted, workflow standards codified, baseline captured. | Static gates + planning docs complete |
| **M1** | Database Infrastructure & Schema | Drizzle ORM client, core database tables, migrations, seeds, connection pool. | Real PostgreSQL integration tests |
| **M2** | Identity, RBAC & Authentication | Better Auth self-managed integration, password hashing, sessions, Admin MFA. | Auth integration tests + session cookies |
| **M3** | Catalog, Pricing & Inventory | Products, variants, integer minor units calculation, concurrency-safe stock. | Concurrency tests + snapshot tests |
| **M4** | Cart, Checkout & Orders | Guest/user cart merging, address validation, idempotent checkout, order snapshots. | E2E checkout test + order immutability |
| **M5** | Payments & Webhook Infrastructure | Stripe & Conekta adapters, signature verification, duplicate webhook ledger. | Webhook integration + mock provider tests |
| **M6** | Storefront, Design System & i18n | Responsive UI, WCAG 2.2 AA tokens, en & es-MX localization, SEO metadata. | Accessibility audit + i18n key audit |
| **M7** | Administration & Email Notifications | Protected admin dashboard, catalog/order management, transactional SMTP emails. | Auth guards + Mailpit integration tests |
| **M8** | Hardening, Optional AI Module & Acceptance | Storage adapter, async job engine, AI deliverable contracts, final evidence report. | Full verification suite + 0 failures |
