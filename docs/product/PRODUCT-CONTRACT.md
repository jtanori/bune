# Product Contract
**Template Name:** Commerce Starter  
**Deployment Model:** One store per deployment  
**Architecture:** Modular Monolith

---

## 1. Core Purpose
To provide a production-ready, highly maintainable e-commerce starter that eliminates repetitive boilerplate while enforcing an evidence-backed verification workflow for AI agents and human developers.

---

## 2. Invariants (Non-Negotiable Rules)
1. **Server-Authoritative Calculation:** Total amounts, taxes, discounts, and shipping must be computed on the server. The client cannot dictate prices.
2. **Integer Minor Units:** All financial values are stored and calculated as integers (e.g., $10.50 USD = `1050`).
3. **Immutable Order History:** Completed orders must preserve point-in-time snapshots of product names, SKUs, variants, prices, and customer addresses. Future catalog changes must never alter past orders.
4. **Authoritative Payment Confirmation:** Orders are marked `paid` solely upon cryptographic webhook or server-to-server confirmation from the payment provider.
5. **Separation of Concerns:** Orders, Payments, and Fulfillment represent distinct states and lifecycles.
6. **No Silent Mocking:** External integrations (payments, storage, email, LLMs) report one of three explicit states: `ok`, `fail`, or `not_configured`.

---

## 3. Explicit Exclusions (Out of Scope for Core MVP)
- Multi-tenant SaaS partitioning (this is one store per deployment).
- Visual drag-and-drop page builders.
- Marketplace multi-vendor capabilities.
- Subscription billing platforms.
- Multi-warehouse routing engines.
- Generic AI prompt playgrounds.
