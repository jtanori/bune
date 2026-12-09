# Epic Definitions

## EPC-01: Foundation & Workflow Architecture (M0)

- **Objective:** Establish the standard development rules, ADR catalog, and issue workflow.
- **Affected Domains:** All / Infrastructure
- **Verification Strategy:** Static lint, typecheck, documentation trace.

## EPC-02: Database & Core Persistence (M1)

- **Objective:** Build Drizzle ORM schema, migrations, connection pool, and development seeds.
- **Affected Domains:** All modules
- **Verification Strategy:** Execute migrations against real PostgreSQL; run seed assertions.

## EPC-03: Identity, Authorization & Security (M2)

- **Objective:** Implement customer registration, secure sessions, RBAC, and Admin MFA.
- **Affected Domains:** Identity, Authorization, Customers
- **Verification Strategy:** Integration test suite for login, session expiry, role barriers, and MFA.

## EPC-04: Commerce Core — Catalog, Pricing & Stock (M3)

- **Objective:** Category-agnostic catalog, integer pricing calculations, concurrency-safe inventory.
- **Affected Domains:** Catalog, Pricing, Inventory
- **Verification Strategy:** Race condition tests for inventory (`SELECT FOR UPDATE`), price snapshot tests.

## EPC-05: Transactional Flow — Cart, Checkout & Orders (M4)

- **Objective:** Guest/user cart management, idempotent checkout, immutable order preservation.
- **Affected Domains:** Cart, Checkout, Orders
- **Verification Strategy:** Integration test for cart merge, order creation, and address validation.

## EPC-06: Payment Processing & Webhooks (M5)

- **Objective:** Provider adapters (Stripe, Conekta), webhook signatures, replay protection.
- **Affected Domains:** Payments, Orders
- **Verification Strategy:** Cryptographic signature tests, replay event deduplication tests.

## EPC-07: Storefront UI & Internationalization (M6)

- **Objective:** Component catalog, design tokens, locale routing (`en`, `es-MX`), SEO metadata.
- **Affected Domains:** Design System, Content, SEO, Storefront
- **Verification Strategy:** Axe accessibility scans (WCAG 2.2 AA), missing translation key scanner.

## EPC-08: Admin Operations & Notifications (M7)

- **Objective:** Backoffice catalog/order management, transactional emails via Mailpit.
- **Affected Domains:** Administration, Notifications
- **Verification Strategy:** Server-side admin role check tests, Mailpit SMTP receipt checks.

## EPC-09: Optional Deliverables & Release Readiness (M8)

- **Objective:** Storage adapter, async LLM deliverable engine, Playwright E2E suite, final handoff.
- **Affected Domains:** Generated Deliverables, Storage, Jobs
- **Verification Strategy:** Async job execution, JSON schema validation, full E2E journeys.

## EPIC-012: Legal, Compliance & Communications (M9)

- **Objective:** DB-backed legal identity/documents with owner-only governance, a Mexico
  jurisdiction pack, versioned consent, Resend production email, newsletter lifecycle, and a
  persistent contact inbox.
- **Affected Domains:** Compliance, Identity/Authorization, Communications, Operations, Database
- **Verification Strategy:** Real PostgreSQL integration for legal/owner/contact flows, Mailpit
  integration for email, Neon branch smoke for runtime/migrations, release-audit fixtures, and
  CI six-gate runs.
- **Tracker:** [EPIC-012](epics/EPIC-012-legal-compliance-and-communications.md)
- **ADR:** [ADR-032](../adr/ADR-032-legal-data-model-owner-governance.md) (Proposed)

- **ISS-125 status:** Closed — DB-backed legal reads, `base` pack and public
  rendering merged in [PR #68](https://github.com/jtanori/com/pull/68). Evidence:
  [`reports/ISS-125-VERIFICATION.md`](../../reports/ISS-125-VERIFICATION.md).
- **ISS-126 status:** Closed — owner legal editor, Mexico pack, consent capture and
  compliance release gate merged in [PR #72](https://github.com/jtanori/com/pull/72).
- **ISS-127 status:** Open (Verification) — Resend/Mailpit provider contract,
  newsletter lifecycle (migration `0012` expand + backfill), signed stateless
  unsubscribe links, contact consent + acknowledgment, the DB-backed rate limiter,
  and the contact-before-email inbox shipped in [PR #166](https://github.com/jtanori/com/pull/166);
  the release gate blocks a non-delivering transport and requires `CONTACT_EMAIL`
  and `UNSUBSCRIBE_SECRET` in production. The full helpdesk remainder (reply,
  notes, tags, assignment, search, export) is [#175](https://github.com/jtanori/com/issues/175).
  A live Resend send is **BLOCKED** in the sandbox (no production key); everything
  else is verified locally. Evidence:
  [`reports/ISS-127-LOCAL-EVIDENCE.md`](../../reports/ISS-127-LOCAL-EVIDENCE.md).
- EPIC-012 remains open only for #54.

## EPIC-013: Operational Maturity & Hardening (audit-derived)

- **Purpose:** close the reliability, security, and operational gaps found in
  `docs/planning/GLOBAL-AUDIT.md` across the 12 audit categories.
- **Scope:** RLS (G-156), LLM cost controls (G-157), observability (G-158),
  restore/rollback drills (G-159), dependency advisories (G-160), CSP (G-161),
  CDN/ISR (G-162), ARCO data rights (G-163), incident readiness (G-164).
- **Prerequisite:** the mechanical fix session (`scripts/fixes/00-run-all.sh`)
  and the Sprint-0 correctness issues from the three page audits.
- **Tracker:** `docs/planning/issues/ISS-15*.md`, `ISS-16*.md` where a spec still exists; GitHub issues are the record (ADR-037).
- **ISS-164 status:** Verification — runbook incident section reviewed against a
  real local drill (`reports/drills/incident-outage-2026-12-09.md`), a public
  status page (`/[locale]/status`, ADR-044) linked from the footer and error
  boundaries, a post-incident template plus its first use
  (`docs/operations/incidents/`), and a repeatable drill script. The drill found
  two defects the documents had hidden: `/status` was gated behind maintenance
  mode, and the probe took 5s to report an outage. **Not done:** the SEV-1
  "reach a human in 5 minutes" criterion needs the ISS-158 Phase D pager, and the
  quarterly game-day calendar entry is an owner action.

## EPIC-014: Design System Contract (audit-derived)

- **Purpose:** make the advertised "theme without editing components" promise true by unifying the
  token vocabulary, adding the atom/molecule/organism layer, and giving every surface (storefront,
  admin, account, auth, legal, error) a contracted default implementation.
- **Scope:** tokens + generated CSS (`ISS-200`), atoms (`ISS-201`), auth/admin form migration
  (`ISS-202`), admin surfaces (`ISS-203`), storefront templates/screens/slots (`ISS-204`), token
  token adoption/migration (`ISS-205`), prompts/docs (`ISS-206`), governance gates (`ISS-207`), config split
  (`ISS-208`), component catalog + contributor guide + anti-duplication (`ISS-210`).
- **Affected Domains:** Design System, Storefront, Administration, Account, Compliance UI.
- **Prerequisite:** none for Sprint 0; `ISS-203`+ runs with the surface work it touches. Read
  `docs/specs/DESIGN-SYSTEM_SPEC.md` first.
- **Verification Strategy:** token completeness + contrast tests, component contract tests, surface
  contract tests, token/override/fallback e2e, and the static design-system gate in `verify` (a full
  surface × theme × mode × density matrix is not present).
- **Tracker:** `docs/planning/issues/ISS-20*.md` where a spec still exists; GitHub issues are the record (ADR-037).
- **Audit / ADR:** `docs/planning/DESIGN-SYSTEM-AUDIT.md`, `docs/adr/ADR-034-component-surface-token-architecture.md`.
