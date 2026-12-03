# EPIC-011: Merchant Growth & Marketing Features

- **Status**: Open
- **Prerequisite**: EPIC-010 hardening (ISS-104 theming must land first)

## Objective
Expand Commerce Starter from a functional commerce/booking core into a
merchant-competitive platform: production product modeling, SEO/marketing
infrastructure, purchase-time customizations, a minimally useful backoffice,
and AI-prompt-assisted creative generation — each feature optional, preserving
the starter's flexibility.

## Child Issues (execution order)
1. `ISS-114`: System-wide SEO (sitemap, robots, JSON-LD, OG) + newsletter capture
2. `ISS-113`: Product core — sale pricing, logistics, public attributes
3. `ISS-115`: Purchase-time product customizations (options → cart → order snapshot)
4. `ISS-117` Phase 1: Minimal dashboard — orders, product list/edit, inventory, role-branched home
5. `ISS-116`: Admin product Prompts tab (requires ISS-117-P1 edit screen)
6. `ISS-117` Phase 2: Sessions management + Customers
7. `ISS-117` Phase 3: Jobs / Deliverables / Newsletter viewers

EPIC-010 retains hardening issues: ISS-104 (theming wiring — prerequisite
above) and ISS-105 (outbound payment intents — last).

## Explicitly deferred (v2)
Promo/discount engine, abandoned-cart recovery, bundles/kits, cross-sells,
store settings UI, shipping zones, analytics suite, webhook event log viewer,
DB-backed prompt templates, LLM prompt enhancement, direct media generation.

## GitHub tracking

| Issue | Spec | GitHub |
|---|---|---|
| EPIC-011 | this file | #16 |
| ISS-114 | docs/planning/issues/ISS-114-marketing-and-seo-features.md | #15 |
| ISS-113 | docs/planning/issues/ISS-113-high-end-product-core-features.md | #14 |
| ISS-115 | docs/planning/issues/ISS-115-product-customizations.md | #17 |
| ISS-116 | docs/planning/issues/ISS-116-admin-product-prompts.md | #18 |
| ISS-117 | docs/planning/issues/ISS-117-minimal-commerce-dashboard.md | #19 |
| ISS-104 (EPIC-010) | docs/planning/issues/ISS-104-wire-store-slots-and-commerce-screens.md | #5 |
| ISS-105 (EPIC-010) | docs/planning/issues/ISS-105-outbound-payment-intent-creation.md | #6 |
8. `ISS-119`: Headless HTTP API (`/api/v1/*`) & self-describing Agent Spec (`/spec`)
