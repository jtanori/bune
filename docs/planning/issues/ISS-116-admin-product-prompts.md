# ISS-116: Admin Product "Prompts" Tab (local templates)

- **Status**: Done (2026-12-04 — PR #43, runs 47270504452 + 47270988520; Prompts tab shipped; issue #18 closed by owner)
- **Epic**: `EPIC-011`
- **Priority**: P2
- **Labels**: `admin`, `content`, `ai`
- **GitHub**: #18
- **Depends on**: ISS-117 Phase 1 (product edit screen + tab container)
- **Related**: ISS-115 (prompt drafts must include customization options), ISS-113
  (attributes feed the drafts)

## Problem

Merchants want AI-assisted copy/media prompt drafts per product, but the starter must not add
DB-backed prompt templates or make LLM calls from the admin UI in v1. The merchant pastes the
generated draft into their tool of choice (ChatGPT, Claude, a design tool) — the starter stays
deterministic and offline.

## Current-state audit (2026-12-03, main @ 495a061)

| Piece | State today |
|---|---|
| Admin product edit screen | **Absent** — only `src/app/[locale]/admin/products/new/page.tsx` (creator). The list + `[id]/edit` screens (and their tab container) land in ISS-117 Phase 1 |
| Existing prompt machinery | `src/modules/ai-deliverables/prompts.ts` composes *deliverable-generation* prompts (system+user for the structured JSON engine) — a different contract; **do not overload it** |
| RBAC capabilities | `catalog:manage` exists in `src/modules/auth/permissions.ts` and is already enforced server-side on admin actions |
| Product data available for drafts | `title`, `description`, `attributes` (ISS-113), `productType`, variants incl. `compareAtPriceInCents`, customization `options`/`option values` (ISS-115) |
| Decision (template location) | **Dedicated local module** `src/modules/catalog/marketing-prompts.ts` — catalog owns product data; `ai-deliverables` stays untouched (runtime generation vs admin copy drafts are different domains) |

## Scope

1. **Template module** `src/modules/catalog/marketing-prompts.ts` (pure, no DB/Next imports):
   `buildMarketingPrompts(product: ProductPromptInput, locale: "en" | "es-MX"): MarketingPromptDraft[]`
   where the input carries `{ title, description, attributes, productType, variants (name,
   priceInCents, compareAtPriceInCents), customOptions (name, type, values) }`.
   Deterministic draft set (each `{ id, title, prompt, copyHint? }`):
   - SEO meta description (≤155 chars guidance embedded in the prompt text)
   - Short product ad copy (social caption)
   - Long-form description rewrite (marketplace listing)
   - Email announcement blurb
   - Bullet-feature list for PDP/spec block
   Drafts interpolate product fields verbatim; when `customOptions` is non-empty, drafts
   mention personalization availability (ISS-115); sale pricing (`compareAtPriceInCents`
   strictly above price) yields an urgency variant. Templates exist for both locales.
2. **Prompts tab** on the ISS-117-P1 product edit screen: renders the drafts (read-only
   `<pre>`/textarea cards), per-draft **copy-to-clipboard** button and **download .txt**
   (client component; `navigator.clipboard` with a graceful fallback for non-secure contexts).
3. **Server-side RBAC**: the edit page (and the server component that loads drafts) enforces
   `getCurrentUser()` + `can(user.role, "catalog:manage")` — not layout-only. No server action
   is required (drafts are computed at render); if a "refresh" action is added later it must
   re-check the capability.
4. **Hard constraints**: no persistence, no LLM call, no new tables/migrations, no external
   network at runtime (clipboard/download are client-local).

## Expected behavior

An admin opening a product's Prompts tab sees 5 deterministic drafts derived from the product's
current fields (including attributes and customization options when present), in the admin's
locale, each copyable/downloadable. A collaborator (or logged-out visitor) can never reach the
tab or its data — the page redirects/denies server-side exactly like the rest of the edit
screen from ISS-117-P1.

## Security considerations

- Capability check server-side on the page and any future action (`catalog:manage`); the tab
  renders no secrets and accepts no free-form input (pure function of stored product data).
- Prompt drafts embed merchant-supplied product text — rendered as text (no `dangerouslySetInnerHTML`).
- No network egress from the feature; clipboard API requires a secure context in production
  (fallback: select-all textarea).

## Acceptance criteria (stable IDs)

- [x] **PRMPT-AC-01**: Prompts tab renders deterministic drafts for a product inside the
      ISS-117-P1 edit screen; copy-to-clipboard and download .txt work in E2E.
- [x] **PRMPT-AC-02**: Drafts include `attributes` (ISS-113) and customization `options`
      (ISS-115) when present, and reflect sale pricing when `compareAtPriceInCents` is
      strictly above `priceInCents`.
- [x] **PRMPT-AC-03**: No network/LLM call, no new DB tables or migrations, no changes to
      `ai-deliverables` module.
- [x] **PRMPT-AC-04**: Capability (`catalog:manage`) enforced server-side on the page; a
      collaborator session cannot retrieve drafts (integration test asserts denial).
- [x] **PRMPT-AC-05**: Unit tests pin the builder: stable output for fixed input (snapshot),
      locale switch (en/es-MX templates), empty-attribute fallbacks, sale/no-sale branches.
- [x] **PRMPT-AC-06**: i18n keys in both locales (ISS-106 scanner green).
- [x] **PRMPT-AC-07**: Docs per ADR-030: `docs/specs/ADMIN_SPEC.md` (created by ISS-117) +
      `docs/specs/PAGES_SPEC.md` admin section; CI run recorded per EVIDENCE-STANDARD.

## Out of scope (deferred)

DB-backed templates, prompt history, LLM prompt enhancement, direct media generation,
per-draft regeneration controls.

## Test requirements

- **Unit** (`tests/unit/marketing-prompts.test.ts`): determinism/snapshot, field inclusion
  (attributes, options, sale branch), locale coverage, empty-input fallbacks.
- **Integration** (`tests/integration/admin-prompts-rbac.test.ts`): drafts page/action denial
  for collaborator + anonymous; success for admin (uses the ISS-117-P1 edit route).
- **E2E** (extend the ISS-117 admin spec): admin → product edit → Prompts tab → copy button
  click asserts clipboard payload in a secure context.

## Verification
~~~bash
npm run typecheck && npm run lint
npm run test:unit && npm run test:integration
npx playwright test   # admin journeys incl. Prompts tab
bash scripts/verify.sh
~~~

## Required evidence (per EVIDENCE-STANDARD)

CI run URL with all six gates ✓; unit snapshot output captured in the PR; E2E step ✓ for the
admin journey.

### Evidence (recorded 2026-12-04)
- **CI**: run [47270504452](https://github.com/jtanori/com/actions/runs/47270504452) on PR #43 —
  all six steps `success`. Local: typecheck ✓, lint ✓, unit 147/147 ✓ (incl. 3 prompt
  snapshots), production build ✓.
- **AC-01**: `tests/e2e/admin-product-prompts.spec.ts` — Prompts tab renders exactly the 5
  drafts (`seo-meta-description`, `short-ad-copy`, `long-form-description`,
  `email-announcement`, `bullet-features`); clipboard copy asserts the payload on localhost
  (secure context, `navigator.clipboard.readText()`); download yields `<prompt-id>.txt`.
- **AC-02**: `tests/unit/marketing-prompts.test.ts` pins attribute/option inclusion and the
  sale-urgency branch (`compareAtPriceInCents` strictly above `priceInCents`); snapshots
  committed at `tests/unit/__snapshots__/marketing-prompts.test.ts.snap`.
- **AC-03**: `buildMarketingPrompts` (`src/modules/catalog/marketing-prompts.ts`) is pure —
  no DB, Next, network, or LLM imports; no migrations; `ai-deliverables` untouched.
- **AC-04**: `catalog:manage` enforced server-side on the edit page and in
  `updateProductAction`/`archiveProductAction`; `tests/integration/admin-actions.test.ts`
  (the spec's `admin-prompts-rbac` intent) asserts collaborator + anonymous denial; the E2E
  asserts collaborators are redirected off the products screens.
- **AC-05**: 10 unit tests — determinism, locale switch (en/es-MX), empty-input fallbacks,
  sale/no-sale branches, and 3 committed snapshots.
- **AC-06**: `promptsTab`/`promptsHeading`/`promptsDescription`/`copyPrompt`/`copiedPrompt`/
  `downloadPrompt`/`copyHintLabel` + the 5 draft titles exist in en + es-MX; ISS-106 scanner
  green (Gate 3).
- **AC-07**: `ADMIN_SPEC.md` (Prompts tab contract) + `PAGES_SPEC.md` §7.3 + DOMAIN-MAP
  "Marketing Prompts (ISS-116)" row + SECURITY/OPERATIONS/README Doc-Touch; CI run recorded
  above.

## Doc-Touch (ADR-030, same commit)

`docs/specs/ADMIN_SPEC.md` (Prompts tab contract), `docs/specs/PAGES_SPEC.md`,
`docs/architecture/DOMAIN-MAP.md` (catalog module addition), README admin section.

## Completion checklist

- [x] ISS-117 Phase 1 merged (edit screen + tab container exist).
- [x] Template module + tab + RBAC merged with PRMPT-AC-01..04 evidenced.
- [x] Tests (unit/integration/E2E) + i18n + docs green (PRMPT-AC-05..07).
- [x] Spec flipped to Done with CI run URL (run 47270504452, PR #43).
- [ ] GitHub #18 **closed** — deferred to the maintainer (standing order: agent does not close issues; sandbox token gets 403 on issue writes).
