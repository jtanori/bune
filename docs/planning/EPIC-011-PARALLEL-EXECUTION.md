# EPIC-011 — Parallel Execution Plan

> **Historical (2026-12-09).** EPIC-011 is closed and its epic/spec files were
> retired per ADR-037. This document is kept as a record of the parallel-agent
> coordination plan; paths to deleted specs are historical, not live links.

- **Status**: Historical — EPIC-011 and its children are closed
- **Epic**: `EPIC-011` (retired; see [`EPICS.md`](./EPICS.md) and the closed GitHub issues)
- **Baseline**: `main` @ `80fb799`
- **Purpose**: split the remaining EPIC-011 issues across **two agents working concurrently**
  with **zero file overlap**, per `docs/agent-workflow/WORKFLOW.md` §6 (ISS-112 multi-agent
  isolation). This doc is the coordination contract — both agents reference it, and Agent B's
  brief (§6) is self-contained so that agent can start without further questions.

## 1. Ground rules (from WORKFLOW.md §6)

- One branch/worktree per agent, branched from `main`; never edit the same working tree.
- **Do not assign the same files to two parallel agents** — the ownership matrix (§3) is binding.
- Concurrent `typecheck`, `lint`, `test:unit` are safe. **Serialize** `verify.sh`
  (integration + E2E) and any dev server **if the two agents share one machine** (Docker ports
  5433/9002/1026, Playwright 3000). Separate sandboxes have isolated ports → run in parallel.
- Every PR is CI-green (all six gates) before review. Capture evidence per EVIDENCE-STANDARD.
- **Do not close GitHub issues** until the owner explicitly says so (current standing order).
- Doc-Touch (ADR-030) rows for every subsystem touched land in the same commit.

## 2. Workstream split

| | **Stream A** — storefront + admin | **Stream B** — API + ops |
|---|---|---|
| **Agent** | this session (`arena/bf09fee3-com`) | the other agent (own branch) |
| **PR 1** | #15 ISS-114 — SEO + newsletter backend | #21 ISS-119 — headless `/api/v1` + `/spec` |
| **PR 2** | #19 ISS-117 **P1** + #18 ISS-116 — admin core + Prompts tab | #20 ISS-118 — release gate |
| **PR 3** | #19 ISS-117 **P2/P3** — relationships + ops visibility | — |
| **Why sequential** | P3 needs P1's `newsletter_subscribers` table + P1's admin screens | release gate runs last by convention |

The split is **dependency-forced**: the admin chain (#19 P1→P2/P3, #18) and the newsletter table
it needs stay in one stream; the API/release track is fully independent. Effort is roughly
balanced (A: medium + large + medium; B: large + medium).

## 3. File-ownership matrix (binding — no overlap)

| Area / files | Stream A | Stream B |
|---|---|---|
| `src/modules/seo/*`, `src/app/sitemap.ts`, `src/app/robots.ts` | ✅ A | — |
| PDP/catalog pages, `src/components/sections/newsletter-section.tsx`, `src/app/actions/{commerce,newsletter,contact}.ts` | ✅ A | — |
| `src/infrastructure/db/schema.ts` (newsletter), `drizzle/0005_*` | ✅ A | — (coordinate) |
| `messages/en.json`, `messages/es-MX.json` | ✅ A | — **avoid** |
| `src/app/[locale]/admin/**`, `src/app/actions/{portal,admin}.ts` | ✅ A | — |
| `src/modules/catalog/marketing-prompts.ts` | ✅ A | — |
| `src/app/api/v1/**`, `src/app/api/spec/**`, `src/middleware.ts` (CORS) | — **avoid** | ✅ B |
| `src/config/store.config.ts` (headless toggle) | — **avoid** | ✅ B |
| `docs/adr/ADR-031-*`, `docs/guides/HEADLESS-API.md` | — | ✅ B |
| `scripts/release-audit.sh`, `.github/workflows/release.yml`, `reports/`, `docs/operations/*` | — | ✅ B |
| `docs/architecture/{DOMAIN-MAP,ARCHITECTURE}.md`, `README.md` | ⚠️ shared | ⚠️ shared |

## 4. Coordination rules

1. **`messages/*.json` is Stream-A-only.** Stream B's API returns machine-readable error codes,
   not i18n UI strings — do not edit message catalogs. If B truly needs a user-facing string,
   flag it to A rather than editing.
2. **Migrations:** A owns `0005` (newsletter). B assumes **no new tables** (headless API reuses
   `sessions`, catalog, commerce, booking). If B ever needs one, it is `0006` and must be
   coordinated with A to avoid a numbering collision.
3. **`store.config.ts` + `middleware.ts` are Stream-B-only** (headless toggle + CORS). A uses the
   existing `features.enableNewsletter` flag and does not touch these.
4. **Shared architecture docs** (`DOMAIN-MAP.md`, `ARCHITECTURE.md`, `README.md`): both streams
   append their module entries (Doc-Touch). These are append-only; if the second PR to merge
   conflicts, the **second merge rebases on `main` and resolves** — low risk, doc-only.
5. **Branches/PRs:** each agent works on its own branch off `main` and opens its own PRs. Keep
   the branch rebased on current `main` before opening a PR so diffs stay clean.
6. **Merge order:** A and B are independent — their PRs may merge in any interleaved order, as
   long as each stream's internal order holds (A: #15 → #19-P1+#18 → #19-P2/P3; B: #21 → #20).

## 5. Acceptance-criteria pointers (source of truth = the spec files)

- **Stream A:** `docs/planning/issues/ISS-114-marketing-and-seo-features.md` (SEO-AC-01..07),
  `ISS-117-minimal-commerce-dashboard.md` (DASH-P1-AC-*, DASH-P2-AC-*, DASH-P3-AC-*),
  `ISS-116-admin-product-prompts.md` (PRMPT-AC-01..07).
- **Stream B:** `docs/planning/issues/ISS-119-headless-api-and-agent-spec.md` (API-AC-01..07),
  `ISS-118-production-readiness-release-gate.md` (REL-AC-01..06).

## 6. Agent B brief (self-contained — start here)

**You own Stream B: two sequential PRs.**

**Read first (in order):**
1. `docs/agent-workflow/WORKFLOW.md` (operating procedure + §6 isolation rules)
2. `AGENTS.md`, `docs/architecture/ARCHITECTURE.md`, `docs/architecture/DOMAIN-MAP.md`
3. `docs/planning/EPIC-011-PARALLEL-EXECUTION.md` (this file — §3 ownership is binding)
4. `docs/planning/issues/ISS-119-headless-api-and-agent-spec.md` → then
   `docs/planning/issues/ISS-118-production-readiness-release-gate.md`
5. Relevant ADRs + `docs/specs/` for the subsystems you touch

**PR-B1 = #21 ISS-119 (headless HTTP API + self-describing agent spec):**
- Build `src/app/api/v1/**` (browse → cart → reserve booking slot → checkout → view
  order/session), Bearer-token auth resolving against the existing `sessions` table, and
  `X-Cart-Id` handling. **Zero cookie dependency** for external clients.
- CORS middleware in `src/middleware.ts` (or an `/api/v1` middleware): reject non-allowlisted
  origins, reflect allowlisted with `Vary: Origin`, never `*` with credentials, handle `OPTIONS`.
- `GET /spec` → valid OpenAPI 3.1.0 JSON covering all `/api/v1/*` (structural unit test parses
  it; no external validator dependency). `GET /spec/agent` → Markdown with dynamic base URL +
  end-to-end recipes for Public-only, Public+Customer, Admin builds.
- Collaborator Bearer token hitting `/api/v1/admin/*` receives **zero monetary fields**
  (query/projection-level absence, integration-proven).
- Record `docs/adr/ADR-031-headless-api-and-spec-contract.md`; implement + document the
  `HEADLESS_STOREFRONT_ONLY` toggle in `src/config/store.config.ts`.
- Carries ISS-113/115 contracts (both Done): product payloads include `attributes` +
  `compareAtPriceInCents` (display-only); cart accepts `selectedOptions`; checkout responses
  expose `options_snapshot`.
- ACs: API-AC-01..07. Tests: unit (OpenAPI structural, JSON-LD-free), integration
  (`tests/integration/headless-api.test.ts` journey + CORS + revenue-opacity), docs per ADR-030.

**PR-B2 = #20 ISS-118 (production-readiness release gate):**
- `scripts/release-audit.sh`: env-contract validator (BLOCK-severity vars; dev-default/localhost
  detection), log-hygiene scanner (seeded `console.log(process.env.*SECRET*)` fixture), migration
  safety (pending journal entry; destructive op without `// allow-destructive:` comment). Writes
  `reports/release-audit.md`.
- `.github/workflows/release.yml`: runs in `environment: production`, reads prod secrets, is the
  **sole deploy path**; PRs still run only `verify.sh`.
- ACs: REL-AC-01..06. Tests: unit (`tests/unit/release-audit-checks.test.ts` severity matrix +
  negative-path subprocess fixtures).

**Files you OWN:** everything in the Stream-B column of §3. **Files you MUST NOT edit:** the
Stream-A column (especially `messages/*`, `schema.ts`, `drizzle/*`, `admin/**`, `modules/seo`,
`actions/{portal,admin,commerce,newsletter,contact}.ts`). Shared architecture docs: append only.

**Constraints:** own branch off `main`; CI-green PRs; capture evidence per EVIDENCE-STANDARD;
**do not close #21/#20** (standing order); if you need a migration or a message-catalog edit,
stop and coordinate with Stream A.

## 7. Agent A brief (this session — for the record)

**You own Stream A: three sequential PRs.** #15 ISS-114 (SEO-AC-01..07) → #19 ISS-117 P1 +
#18 ISS-116 (DASH-P1-AC-*, PRMPT-AC-*) → #19 ISS-117 P2/P3 (DASH-P2/P3-AC-*). Own files: the
Stream-A column of §3. Do not edit Stream-B files (`api/v1`, `middleware.ts`, `store.config.ts`,
release scripts). Start with PR-A1 only after the current coordination PR merges.

## 8. Definition of done (epic level)

EPIC-011 closes when every child spec is **Verified** (evidence captured) and
`docs/planning/VERIFICATION-DEBT.md` is empty. Issues are closed only on explicit owner
instruction.
