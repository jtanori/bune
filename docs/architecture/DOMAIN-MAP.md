# Domain Map & Responsibilities

Implemented modules live under `src/modules/`; empty scaffolding directories are not listed (see ARCHITECTURE.md §1).

| Domain | Responsibilities | Key files | Public surface |
|---|---|---|---|
| **Identity & Auth** | Registration, scrypt credentials, sessions, TOTP MFA | `modules/identity/*`, `modules/auth/service.ts` | `registerUser`, `authenticateUser`, `getCurrentUser` |
| **Authorization / RBAC** | Capability matrix, action guards, admin layout | `modules/auth/permissions.ts`, `modules/authorization/guards.ts` | `assertCan`, `assertAuthenticated` |
| **Collaborators** | Profiles, weekly availability, exceptions, assigned-scope order views (no revenue) | `modules/collaborators/service.ts` | `collaboratorService.*` |
| **Catalog** | Categories, products (physical/digital/booking), variants, images | `modules/catalog/*` | `catalogService.listProducts/getProductBySlug/createProduct/archiveProduct` |
| **Pricing** | Integer minor units, totals, formatting | `modules/pricing/*` | `calculateOrderTotals`, `formatMoney` |
| **Inventory** | Stock levels, row-locked reservations, commit/release | `modules/inventory/*` | `inventoryService.reserveStock/commitStock/releaseReservation/adjustStock` |
| **Cart** | Guest cookie carts, user carts, merging | `modules/cart/*`, `providers/cart-provider.tsx` | `cartService.getCart/addItem/mergeGuestCart` |
| **Orders & Checkout** | Idempotent checkout, immutable snapshots, order records | `modules/orders/*`, `actions/commerce.ts` | `orderService.checkout/getOrderById/updateOrderStatus` |
| **Payments** | Stripe/Conekta webhook verification, replay ledger, stock effects (outbound intents pending ISS-105) | `modules/payments/*`, `api/webhooks/*` | `verifyWebhookSignature`, `handleWebhook` |
| **Booking** | Weekly slots + exceptions, pending holds, expiry, 24h/1h reminders, state machine, Jitsi | `modules/booking/*`, `api/jobs/process` | `reserveSlotForCheckout`, `confirmBookingForOrder`, `processExpiredPendingBookings`, `processUpcomingBookingReminders` |
| **Jobs** | Durable queue (SKIP LOCKED), retries/backoff, worker registry | `modules/jobs/*` | `jobService.enqueue/acquireNextJob/completeJob/failJob`, `defaultWorker` |
| **Email** | Mailpit HTTP / Resend adapters, order + booking templates | `modules/email/*`, `modules/booking/email.ts` | `emailService.send`, `sendBookingEmail` |
| **Storage** | S3/MinIO upload, presigned download, object info | `modules/storage/*` | `storageService.uploadFile/getSignedDownloadUrl/getObjectInfo` |
| **AI Deliverables** | Generic LLM config, structured output + deterministic fallback, PDF render, async job | `modules/ai-deliverables/*` | `getLlmConfig`, `aiDeliverablesService.enqueueGenerationJob/processGenerationJob` |
| **SEO** | Runtime sitemap/robots, JSON-LD builders (Product/Offer/BreadcrumbList/ItemList), canonical + hreflang + OG/Twitter metadata, single-source site URL | `modules/seo/*`, `app/sitemap.ts`, `app/robots.ts` | `siteUrl`, `absoluteUrl`, `buildPageMetadata`, `productJsonLd`, `breadcrumbListJsonLd`, `itemListJsonLd`, `serializeJsonLd` |
| **Marketing / Newsletter** | Footer lead capture: normalized (lowercased) emails, case-insensitive dedupe via `lower(email)` unique index, honeypot drop, no PII in logs | `modules/marketing/newsletter.ts`, `actions/newsletter.ts` | `subscribeNewsletterAction`, `normalizeNewsletterEmail` |
| **Compliance / Legal (ISS-125/126)** | Owner-only audited identity/draft/publication/archive/restore/history (immutable withdrawal boundaries), base + MX drafts, fail-visible statutory disclosure, snapshot-verified public rendering, versioned checkout acceptance/replay, migration-aware preflight plus strict post-migration readiness and insert-only seed | `modules/compliance/*`, `config/legal.ts`, `components/sections/legal-document-*`, `infrastructure/db/seed-legal.ts`; tables `legal_settings`, `legal_documents`, `legal_document_versions` (0007), settings CAS/order consent columns (0008), `admin_audit_log` | `getLegalBundle`, `getLegalIdentity`, `getLegalVersions`, `evaluateCompliance`, `readComplianceReport`, `seedLegalDefaults`; owner editor/compliance + six public legal routes |
| **Themes / Slots / Screens** | Presets + CSS variables, slot/screen registries, pack loader, importers | `themes/*`, `scripts/import-*.ts` | `ThemeProvider`, `getSlotComponent`, `registerCommerceScreensPack` |
| **i18n** | Locale routing, catalogs, parity + key scanner | `src/i18n/*`, `messages/*.json`, `tests/unit/i18n*` | `getMessages`, `routing` |
| **Admin Commerce (ISS-117)** | Order detail on immutable snapshots (`options_snapshot`, addresses, payments, linked bookings), product list/edit with variant reconciliation (never deletes — deactivates), dashboard KPI enrichment, low-stock threshold; P2/P3: sessions assign/reassign (Jitsi + voice-only links), customer support lookup, per-queue jobs health + failed-job retry (re-enqueue via the existing jobs service), deliverables viewer with lazy presigned links, newsletter list + streamed CSV export — all capability-gated, collaborator revenue opacity by construction | `src/app/[locale]/admin/**`, `src/app/actions/{admin,portal}.ts`, `src/modules/catalog/service.ts`, `src/modules/marketing/newsletter-csv.ts` | `updateProductAction`, `archiveProductAction`, `catalogService.updateProduct`, `updateOrderStatusAction`, `assignOrderAction`, `assignBookingAction`, `retryJobAction`, `getDeliverableDownloadUrlAction`, `serializeSubscribersCsv` |
| **Marketing Prompts (ISS-116)** | Deterministic, locale-aware marketing draft builder (5 drafts); no LLM/network/tables | `src/modules/catalog/marketing-prompts.ts` | `buildMarketingPrompts`, `MARKETING_PROMPT_IDS` |

Cross-cutting: `infrastructure/db` (schema/client/migrations), `config/store.config.ts`,
`app/api/{health,ready}`.
