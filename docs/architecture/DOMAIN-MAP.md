# Domain Map & Responsibilities

| Domain | Primary Responsibilities | External Dependencies | Public Operations Exposed |
|---|---|---|---|
| **Identity & Auth** | Registration, login, sessions, password recovery, MFA | Database, Email Adapter | `authenticate()`, `getSession()`, `verifyMFA()` |
| **Authorization** | Role checks (`customer`, `admin`), permission policies | Identity | `requireRole()`, `assertPermission()` |
| **Catalog** | Category-agnostic products, variants, SKUs, attributes | Storage Adapter, DB | `getProductBySlug()`, `listProducts()`, `search()` |
| **Pricing** | Integer currency calculation, tax, shipping, discounts | None (Pure domain) | `calculateCartTotals()`, `formatMoney()` |
| **Inventory** | Stock levels, reservation, concurrency-safe decrements | Database (Locks) | `checkAvailability()`, `decrementStock()` |
| **Cart** | Guest cart cookies, user cart DB persistence, cart merging | Pricing, Inventory | `getCart()`, `addItem()`, `mergeCart()` |
| **Checkout** | Step validation, idempotency check, payment initialization | Cart, Payments, Inventory | `initializeCheckout()`, `completeCheckout()` |
| **Orders** | Immutable order snapshots, state machine, history | DB, Notifications | `createOrder()`, `getOrder()`, `updateStatus()` |
| **Payments** | Provider adapters (Stripe, Conekta), webhook validation | External APIs, DB | `createPaymentIntent()`, `handleWebhook()` |
| **Fulfillment** | Physical tracking dispatch, digital deliverable routing | Orders, Storage | `createFulfillment()`, `dispatchDeliverable()` |
| **Notifications** | Transactional templates (email/receipts) | Email Adapter | `sendOrderConfirmation()`, `sendAuthEmail()` |
| **Generated Deliverables** | Optional AI deliverable contracts, async LLM jobs | LLM Provider, Storage | `composePrompt()`, `executeJob()`, `renderOutput()` |
