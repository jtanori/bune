# ISS-125: DB-backed legal document model, `base` pack, and public legal rendering

- **Issue**: ISS-125
- **Status**: Done (2026-12-05) — merged in PR #68; see §Status: Done
- **Epic**: `EPIC-012`
- **Priority**: P0 (High) — `compliance`, `content`, `database`, `i18n`
- **Subsystem**: `src/modules/compliance/*`, `src/config/legal.ts`,
  `src/infrastructure/db/schema.ts`, `src/app/[locale]/{privacy,terms,cookies,shipping}`,
  new `refunds`/`accessibility` routes, `src/components/sections/legal-page-layout.tsx`
- **GitHub**: #52 — https://github.com/jtanori/com/issues/52
- **Depends on**: ISS-124
- **Blocks**: ISS-126, ISS-127

## Problem & audit evidence

Legal pages are hard-coded i18n content, not managed documents.

| Evidence                                             | Current behavior                                                                  | Consequence                                                                                      |
| ---------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `src/app/[locale]/privacy/page.tsx`                  | Builds `LegalPageLayout` from `Pages.privacy*` translation keys                   | Changing legal text requires a code/message-catalog change and redeploy.                         |
| `src/app/[locale]/{terms,cookies,shipping}/page.tsx` | Same pattern                                                                      | No draft/review/publish state, no version history, no per-jurisdiction pack.                     |
| `src/components/sections/legal-page-layout.tsx:19`   | `Last updated: 2025-02-01` is hard-coded                                          | The displayed date is not tied to the document version.                                          |
| `src/config/store.config.ts:53-60`                   | Merchant identity (name, email, phone, address) is a client-bundled constant      | Legal identity cannot be edited at runtime and is not auditable.                                 |
| No `refunds` or `accessibility` route                | The footer cannot link to complete return/cancellation or accessibility documents | Gaps against consumer-protection and accessibility disclosure expectations.                      |
| `docs/adr/ADR-018`                                   | Legal/info pages are local Markdown/MDX                                           | ADR-032 supersedes this for legal/compliance documents; ADR-018 remains for informational pages. |

The starter must support a Mexican merchant without assuming Mexico is the only
jurisdiction. The `base` pack is generic; ISS-126 adds the Mexico-specific pack. All
starter text is **DRAFT — REQUIRES LEGAL REVIEW** and is not legal advice.

## Scope

### A. Legal data model

Add the tables defined in ADR-032:

1. `legal_settings` — singleton row:
   - `compliance_mode` (`demo | live`, default `demo`),
   - `jurisdiction_packs` jsonb (default `[]`),
   - identity fields: `legal_name`, `trade_name`, `tax_id`,
     `address_line1`, `address_line2`, `city`, `state`, `postal_code`, `country`,
     `phone`, `contact_email`, `privacy_email`, `arco_email`, `website`,
     `consumer_authority`, `consumer_authority_url`,
   - `updated_by`, `updated_at`.
2. `legal_documents` — one current row per `document_key + pack + locale`:
   - `document_key`, `pack`, `locale`, `version`, `status` (`draft | published | archived`),
   - `title`, `summary`, `sections` jsonb (`{ id, title, body }[]`),
   - `required_identity_fields` jsonb,
   - `last_reviewed_at`, `reviewed_by`, `updated_by`, timestamps,
   - unique `(document_key, pack, locale)`.
3. `legal_document_versions` — append-only snapshot on publish/review:
   - `document_id`, `version`, `status`, `title`, `summary`, `sections`,
   - `created_by`, `created_at`, `reviewed_by`, `reviewed_at`.
4. `app_settings` and `admin_audit_log` are delivered by ISS-124; legal saves use the
   audit log.

Migrations are additive/expand-phase per ISS-123. No destructive change.

### B. Compliance module

Create `src/modules/compliance/`:

```
types.ts          # LegalDocument, LegalPack, LegalIdentity, ComplianceMode
registry.ts       # base + jurisdiction packs, lookup by key/pack/locale
identity.ts       # resolveLegalIdentity(), missingFields(), placeholder detection
interpolate.ts    # {{legalName}}, {{address}}, {{taxId}}, {{authority}}, ...
readiness.ts      # pure evaluateCompliance() shared by admin and CLI
packs/base/       # privacy, privacy-simplified, terms, cookies, shipping, refunds, accessibility
versions.ts       # CURRENT_LEGAL_VERSIONS derived from active documents + fallback
```

- `base` is always enabled. It contains:
  - `privacy` (integral notice),
  - `privacy-simplified` (short notice for electronic collection points),
  - `terms`,
  - `cookies`,
  - `shipping`,
  - `refunds` (physical returns plus booking/session cancellation/reschedule),
  - `accessibility`.
- Every document is localized `en` and `es-MX`. Spanish is primary for the `mx` pack in
  ISS-126; the `base` pack provides both.
- `status: draft` is the seed state. Every template starts with a visible
  `DRAFT — REQUIRES LEGAL REVIEW` notice.
- Interpolation tokens resolve from `legal_settings`. Unknown tokens are a readiness
  failure, not a silent raw string.
- Placeholder detection covers `TODO`, `TBD`, `Lorem`, `example.com`, `+1 (555)`,
  `123 Architecture Ave`, and `{{...}}` leftovers.
- Overrides: `src/config/legal-overrides.ts` accepts typed partials keyed by document
  key/pack/locale. Enabling a pack or changing copy never requires editing the engine.

### C. Identity resolution

1. Add server-only `src/config/legal.ts`:
   - `getLegalIdentity()` reads `legal_settings`; falls back to `storeConfig.brand`
     values for local/demo.
   - Never reads `NEXT_PUBLIC_*`; never imported by a client component.
2. Server layouts pass a serializable `LegalIdentity` to client consumers (footer,
   checkout consent block, contact/newsletter forms in ISS-126/127).
3. `storeConfig.brand` remains a fallback and a source of non-legal marketing identity;
   it is no longer the legal source of truth.
4. The public footer shows a statutory identity block when a pack requires it (ISS-126
   for `mx`; `base` can render a minimal block).

### D. Public rendering

1. Add a shared server component `LegalDocumentPage` that:
   - resolves the active pack/locale,
   - reads the published document (or draft in demo mode),
   - interpolates identity,
   - renders with the existing `LegalPageLayout`,
   - displays the document version/date and the draft banner when applicable.
2. Switch existing routes:
   - `/[locale]/privacy`
   - `/[locale]/terms`
   - `/[locale]/cookies`
   - `/[locale]/shipping`
3. Add:
   - `/[locale]/refunds`
   - `/[locale]/accessibility`
4. Add footer links for refunds and accessibility; keep i18n UI labels in
   `messages/*.json`, but move legal body copy into the registry/DB seed.
5. Use `data-testid="legal-draft-banner"` for tests.
6. Cache with tag `legal`; owner saves in ISS-126 call `revalidateTag("legal")`.
7. If the DB is empty or unavailable, render code defaults with the draft banner so
   build/prerender does not fail.

### E. Seed

1. Add `db:seed:legal` (production-safe, idempotent):
   - upserts `legal_settings` defaults if absent,
   - inserts `base` pack documents as `draft` for `en` and `es-MX` if absent,
   - never creates users or commerce fixtures.
2. Keep `npm run db:seed` for development; it may call the legal seed.
3. Do not overwrite owner-edited rows on re-run. Only insert missing keys/versions.

## Out of scope

- The owner editor, publish workflow, `mx` pack, consent capture, and release gate
  (ISS-126).
- Email/newsletter/contact consent persistence (ISS-127).
- CFDI/SAT invoicing.
- A rich-text/MDX editor or external CMS.
- Legal counsel; templates are placeholders.

## Expected behavior

- A visitor sees the same public legal routes, now backed by DB documents.
- The owner can later edit identity/documents without a redeploy (editor in ISS-126).
- Draft documents show a visible review banner.
- The last-updated date comes from the document version, not a hard-coded constant.
- Missing identity values are visible to readiness checks, not silently rendered as
  `{{tokens}}`.

## Acceptance criteria

- [ ] **LEG-AC-01**: `legal_settings`, `legal_documents`, and
      `legal_document_versions` exist in `schema.ts` with the columns/constraints in
      ADR-032; migrations are additive and `npm run db:migrate` succeeds locally.
- [ ] **LEG-AC-02**: `base` pack defines privacy (integral + simplified), terms,
      cookies, shipping, refunds, and accessibility in `en` and `es-MX`; every template
      carries `DRAFT — REQUIRES LEGAL REVIEW`.
- [ ] **LEG-AC-03**: The six public routes render the expected document for the active
      locale/pack; `/refunds` and `/accessibility` exist and are linked from the footer.
- [ ] **LEG-AC-04**: Draft documents render the banner with
      `data-testid="legal-draft-banner"`; published documents do not (demo mode still
      shows the banner).
- [ ] **LEG-AC-05**: Interpolation resolves `{{legalName}}`, `{{address}}`, `{{phone}}`,
      `{{contactEmail}}`, and `{{privacyEmail}}`; no raw token remains in rendered HTML.
- [ ] **LEG-AC-06**: Missing or placeholder identity is detected by
      `evaluateCompliance()`/`missingFields()` and surfaced; it is never silently
      treated as valid.
- [ ] **LEG-AC-07**: A DB row overrides the code default; an empty/unavailable DB falls
      back to defaults with the draft banner and does not break the build.
- [ ] **LEG-AC-08**: `legal_settings` is a true singleton; `legal_documents` enforces
      unique key/pack/locale; version snapshots are append-only.
- [ ] **LEG-AC-09**: `db:seed:legal` is idempotent and does not overwrite owner edits;
      running it twice leaves row counts stable.
- [ ] **LEG-AC-10**: Legal identity is resolved server-side; no `NEXT_PUBLIC_*` legal
      identity variable and no client-bundled DB read.
- [ ] **LEG-AC-11**: The displayed last-updated date comes from the document/version,
      not `2025-02-01`.
- [ ] **LEG-AC-12**: ADR-018 is marked superseded for legal documents; ADR-032,
      `docs/specs/PAGES_SPEC.md`, and the new compliance domain doc are updated.

## Security considerations

- Legal identity is public; secrets remain in environment variables.
- Do not render unsanitized HTML from the DB. Sections are plain text/basic markdown
  rendered through a safe renderer; no `dangerouslySetInnerHTML` with owner input.
- Validate all legal settings/documents with Zod on write (ISS-126).
- Owner-only writes are enforced server-side in ISS-126; this issue only reads.
- Do not log full document bodies or personal data.
- The draft banner must be impossible to miss; do not allow live mode to publish a draft
  silently.

## Test requirements

- Unit:
  - registry lookup by key/pack/locale,
  - interpolation and unknown-token handling,
  - placeholder/missing-field detection,
  - readiness evaluation,
  - override-by-key behavior.
- Integration (real PostgreSQL):
  - seed idempotency,
  - DB override vs fallback,
  - unique constraints,
  - version snapshot append-only.
- E2E/route:
  - render `/en/privacy`, `/es-MX/privacy`, `/en/refunds`, `/es-MX/refunds`,
    `/en/accessibility`, banner visibility.
- Static:
  - no `NEXT_PUBLIC_` legal identity reads,
  - no hard-coded `2025-02-01` in legal rendering.
- CI: `bash scripts/verify.sh`.

## Verification

```bash
npm run db:migrate
npm run db:seed:legal
npx vitest run tests/unit/compliance-registry.test.ts tests/unit/compliance-readiness.test.ts
npx vitest run tests/integration/legal-documents.test.ts
npx playwright test tests/e2e/legal-pages.spec.ts
bash scripts/verify.sh
```

## Required evidence

- Migration output and schema inspection for the three tables.
- Seed twice; row-count output proving idempotency.
- Unit/integration test output.
- Rendered HTML snippets showing interpolation and the draft banner.
- CI run URL with all six gates green.

## Documentation updates (ADR-030)

| File                                                    | Change                                                    |
| ------------------------------------------------------- | --------------------------------------------------------- |
| `docs/adr/ADR-032-legal-data-model-owner-governance.md` | implementation cross-reference                            |
| `docs/adr/ADR-018-content-management.md`                | superseded for legal documents                            |
| `docs/domains/compliance.md`                            | new domain doc (tables, registry, rendering)              |
| `docs/specs/PAGES_SPEC.md`                              | `/refunds`, `/accessibility`, legal route behavior        |
| `README.md`                                             | legal content model and seed command                      |
| `.env.example`                                          | no public legal identity vars; document fallback behavior |
| `docs/architecture/DOMAIN-MAP.md`                       | compliance module entry                                   |
| `docs/architecture/ARCHITECTURE.md`                     | legal rendering path                                      |
| `docs/planning/EPICS.md`                                | EPIC-012 child status                                     |

## Execution isolation (ISS-112)

Use a dedicated worktree/branch off `main`. This issue touches `schema.ts` and
`drizzle/`; coordinate migration numbering with ISS-126/127. Serialize `verify.sh` and
any dev server if another agent is running.

## Implementation and verification record

Implemented on `arena/209b6e00-com`, based on `main` `17b3182`:

- Generated additive migration 0007 plus DB-enforced append-only version guards.
- Pure registry/identity/interpolation/readiness helpers and fourteen bilingual
  base templates; per-key/pack/locale copy overrides remain drafts.
- DB-first public reads with `legal`-tag caching, a serializable footer identity,
  six server routes, retained cookie preferences, data-driven dates/version IDs
  and a draft banner outside screen overrides.
- Live draft edits cannot replace a published snapshot. Real DB outages render
  defaults but do not become release-ready. No owner-write UI is added.
- Insert-only `db:seed:legal` uses the direct URL; first run inserted 1/14 rows,
  second run inserted 0/0. Owner edits and live mode survive re-seeding.
- **338 unit tests / 49 files**, **8 new real PostgreSQL integration tests**, and
  production builds (including an unreachable database) pass locally.
- A deliberate live-draft regression makes the registry test fail; restoring
  the guard passes. The full local gate run has only the eight recorded
  baseline Mailpit/MinIO infrastructure failures; browser execution is a CI gate.

Full service-backed [CI run 47465290149](https://github.com/jtanori/com/actions/runs/47465290149) on source commit `dc3dfc3` in
[PR #68](https://github.com/jtanori/com/pull/68) passed Gates 1–6 and 6b,
migration phase/rehearsal/schema drift. GitGuardian and the Vercel preview checks
also passed. This supplies the browser evidence; the issue remains Verification
pending review/merge, not Done.

Full commands, acceptance mapping, baseline limitations and rendered HTML proof:
[`reports/ISS-125-VERIFICATION.md`](../../../reports/ISS-125-VERIFICATION.md).
The PR supplies full service-backed CI and browser evidence; do not mark Done
until those checks and review are green. Production/legal-counsel validation is
not claimed. The owner editor, Mexico pack and release checker remain ISS-126.

## Completion checklist

- [x] Schema and additive migration added
- [x] Compliance module and `base` pack implemented
- [x] Public routes switched and new routes added
- [x] Identity resolution is server-only with fallback
- [x] Draft banner and interpolation tested
- [x] Seed is idempotent and production-safe
- [x] ADR-030 Doc-Touch Matrix files updated
- [x] CI run 47465290149 green (all gates including real integration/browser); local infrastructure exception documented
- [x] Status moved to Done once the merge completed; evidence attached (see §Status: Done)

## Status: Done (2026-12-05)

Merged in PR #68; the Vercel preview deployment of `main` is the production
artifact. The `Verification` status was held for review and merge, both of which
completed — nothing in this issue remained open after the merge, so leaving it
at `Verification` misreported live code as unproven.

**Evidence, unchanged from the record above:** service-backed
[CI run 47465290149](https://github.com/jtanori/com/actions/runs/47465290149)
(Gates 1–6 and 6b, migration phase/rehearsal/schema drift, GitGuardian, Vercel
preview), [`reports/ISS-125-VERIFICATION.md`](../../../reports/ISS-125-VERIFICATION.md),
and the acceptance mapping in §1.

**Re-verified 2026-12-05 on `main`:** `tests/unit/legal-compliance.test.tsx`
plus `tests/unit/legal-review.test.tsx` → **39 tests pass**; the six public
routes (`privacy`, `terms`, `refunds`, and the jurisdiction variants), both
packs (`base`, `mx`) and all fourteen `src/modules/compliance/` helpers are
present on `main`. This re-run is a *regression check that the behaviour still
exists*, not a substitute for the original CI evidence.

**Not claimed, still true:** production/legal-counsel validation. This issue
delivers the mechanism; whether the published copy is legally sufficient for a
given merchant is theirs to decide — the same reasoning that governs ISS-131.

The owner editor, Mexico pack and release checker are ISS-126, which is also
done.

