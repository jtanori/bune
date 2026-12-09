# Design System — Sprint Handoff

**Status:** Phase A landed (contract, audit, ADR-034, prompts, continuity seed).
**Branch / PR:** `docs/design-system-contract` (PR opened after this commit).
**Audit revision:** `79aa8eb`; landed after `d677a6a` (ISS-180/181 only; no design-system files).
**Standard:** [`docs/specs/DESIGN-SYSTEM_SPEC.md`](../specs/DESIGN-SYSTEM_SPEC.md)
**Inventory:** [`docs/specs/COMPONENT-CATALOG.md`](../specs/COMPONENT-CATALOG.md)
**Audit:** [`docs/planning/DESIGN-SYSTEM-AUDIT.md`](./DESIGN-SYSTEM-AUDIT.md)
**Decision:** [`docs/adr/ADR-034-component-surface-token-architecture.md`](../adr/ADR-034-component-surface-token-architecture.md)
**Epic:** `EPIC-014` ([`EPICS.md`](./EPICS.md))

Read [`docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md`](../guides/DESIGN-SYSTEM-CONTRIBUTING.md) before touching UI.

---

## 1. Issues

| ID | GitHub | Title | Depends on | Sprint |
|---|---|---|---|---|
| `ISS-200` | [#106](https://github.com/jtanori/com/issues/106) | Token contract unification + generated CSS | — | 0 |
| `ISS-201` | [#107](https://github.com/jtanori/com/issues/107) | Primitive component library (atoms) | 200 | 0 |
| `ISS-202` | [#108](https://github.com/jtanori/com/issues/108) | Migrate auth, owner setup, admin forms | 200, 201; coordinate 170 | 0 |
| `ISS-203` | [#109](https://github.com/jtanori/com/issues/109) | Admin surface contracts | 200, 201, 202 | 1 |
| `ISS-204` | [#110](https://github.com/jtanori/com/issues/110) | Storefront templates/default screens/slots | 200, 201, 203 | 2 |
| `ISS-205` | [#111](https://github.com/jtanori/com/issues/111) | Token expansion II | 200; runs with 203/204 | 2 |
| `ISS-206` | [#112](https://github.com/jtanori/com/issues/112) | Theming prompts + docs rewrite | 200 | 3 |
| `ISS-207` | [#113](https://github.com/jtanori/com/issues/113) | Design-system governance gates | 200–206 | 3 |
| `ISS-208` | [#114](https://github.com/jtanori/com/issues/114) | Config boundary split | — ; pair with F-C03 | 3 |
| `ISS-210` | [#115](https://github.com/jtanori/com/issues/115) | Catalog + contributor guide + anti-duplication | 200, 201 | 0→3 |

`ISS-209` is reserved for visual regression (post-contract); do not allocate it.

---

## 2. Sprint sequence

### Sprint 0 — Repair the contract (serialize; no parallel UI work)

1. **`ISS-200`** — one token vocabulary, `-rgb` companions, build-time `themes.css`,
   `<html data-theme data-mode data-density>` from cookies, remove inline `<style>`.
   **This is the serialization point:** every other UI PR consumes the config/CSS it changes.
2. **`ISS-201`** — atoms + `cn`/CVA + manifest entries + tests.
3. **`ISS-202`** — migrate auth, owner setup, and admin product forms (they contain invalid utilities).

**Exit:** a preset switch visibly changes the shell/buttons/inputs/cards; no invalid utility remains;
token completeness + contrast tests pass; `npm run verify` green.

### Sprint 1 — Admin and account surfaces

4. **`ISS-203`** — `AdminShell`/`AdminTemplate`/`AdminPageHeader`/`AdminDataTable`/`AdminFilterBar`/
   `AdminEmptyState`; migrate all 28 admin TSX files; fold account/auth surfaces into shared templates.

**Exit:** one shell; zero palette classes in admin/account/auth; density switch works.

### Sprint 2 — Storefront surfaces and slots

5. **`ISS-204`** — five templates, ten default screens, `PromoBar`/`CartDrawer` slot resolution,
   PDP split.
6. **`ISS-205`** — type/space/elevation/motion/layout/component/density token families; migrate
   shadows/radii/containers/arbitrary text.

**Exit:** every screen has a contracted default; every slot has a usage or `reserved`; token families
complete.

### Sprint 3 — Governance and distribution

7. **`ISS-206`** — final prompts/docs pass.
8. **`ISS-207`** — gates at `error`; warn→error evidence attached.
9. **`ISS-208`** — config split; free-shipping single source with F-C03.
10. **`ISS-210`** — finalize the catalog/guide after the atoms/surfaces exist.

**Exit:** CI enforces the contract; the catalog is current; the audit re-runs mechanically.

---

## 3. Parallel-safety rules

- `ISS-200` is **serialized**. Do not start another UI PR that edits `tailwind.config.ts`,
  `src/app/globals.css`, `src/themes/*`, or the generated CSS while it is open.
- `ISS-202` and `ISS-170` (admin product create) touch the same files — merge order or one PR.
- `ISS-208` and F-C03 touch `store.config.ts` — same PR or ordered.
- Use a `git worktree` per agent (`WORKFLOW.md` §6); serialize `bash scripts/verify.sh` (Docker ports +
  Playwright server are shared).
- Never silence a gate to land a surface. Gates start `warn` and flip to `error` only with migration
  evidence (`ISS-207`).

---

## 4. Non-negotiable invariants (every sprint)

- Legal: unchecked required terms/privacy; links outside labels + `aria-describedby`; server-resolved
  versions; draft/integrity warnings outside overrides; MX statutory identity outside the footer slot.
- Checkout: `checkoutAction` / `/api/v1/checkout` is the only order path; no direct persistence.
- Collaborator revenue opacity: never pass `totalInCents`/`subtotalInCents` to collaborator views.
- No weakening of tests, types, lint, authz, or validation.
- ADR-030: update the design-system docs, catalog, and audit addendum in the same commit.

---

## 5. Verification per issue

| Level | What |
|---|---|
| Static | `npm run catalog:check`, palette/manifest/slot/contrast gates (as they land) |
| Unit | tokens/contrast, atoms/molecules, manifest/catalog |
| Integration | surfaces with fixture props, layout attributes, slot overrides |
| E2E | theme × mode × density smoke; legal/checkout journeys unchanged |
| Manual | preset switch visible; density; focus/keyboard spot-check |

Capture command + output + revision per acceptance criterion. Report
`Verified / Implemented (unverified) / Failed / Blocked` separately. Do not mark an issue Done without
evidence.

---

## 6. Re-running the design-system audit

Use `docs/prompts/DESIGN_SYSTEM_AUDIT_PROMPT.md` and `AUDIT-PROCEDURE.md` §1.7. Pin the revision,
measure the seven rows, update `DESIGN-SYSTEM-AUDIT.md` with a dated addendum, and cross-reference
behavioural findings to the four other audit documents (`GLOBAL`, `STOREFRONT`, `DASHBOARD`, `ACCOUNT`)
instead of re-filing them. This is the **fifth** audit document, not a fourth surface audit.

---

## 7. Definition of Done (EPIC-014)

1. `ISS-200`–`ISS-208`, `ISS-210` done with evidence (or explicitly `Blocked` with a reason).
2. Preset switch visibly drives the shipped UI; dark/system and density work.
3. Admin/account/auth use zero palette classes; one shell.
4. All ten storefront screens have contracted defaults; every slot used or `reserved`.
5. Token families complete; generated CSS fresh.
6. Gates at `error`; `npm run verify` green in CI.
7. Catalog generated and current; `AGENTS.md`/`WORKFLOW.md`/templates point at it.
8. Audit addendum records each `DS-*` resolution.

---

## 8. Current handoff — 2026-12-08 (component catalog integration)

The catalog handoff has been completed on the active task branch; the original sprint sequence above
is historical context, not a claim that EPIC-014 or ISS-206/207/210 is closed.

- The manifest now covers all **81** `src/components/**/*.tsx` files with **84 built entries**: 21
  atoms, 21 molecules, 32 organisms, and 10 surfaces. Its five planned-catalog rows are four
  standalone build candidates plus one inline-only SearchField note.
- Token status is explicit and generated from the manifest: 16 palette/migration-pending entries,
  two utility-only entries, and three composition-only wrappers whose children/templates own their
  styling. The remaining 63 entries record token arrays. The upstream `RevokeSessionsForm` entry
  records `space-2` for its `mt-2` layout utility.
- `FormField` was removed because `Field` covers its contract. `SearchField` stays an inline-only
  note for `AdminFilterBar`. The compact status-pill dry run selects the existing `AdminStatusBadge`
  over `Badge`; it adds no component.
- `ProductDetailClient` is recorded as the stable PDP controller. `PdpBuyBox`, `PdpDetails`,
  `PdpBooking`, `SettingsForm`, `SurfaceStateBoundary`, and `CommerceScreenDefault` are now in the
  manifest. `PromoBar` and `CartDrawer` point to their typed locale-layout slots.
- Shared issue/PR templates carry the ISS-206/#112 coordination note and link the spec, catalog, and
  guide. `COMPONENT_BUILD_PROMPT.md`, the contributor guide, and spec §4.1 agree on existing-domain/
  surface placement. `scripts/verify.sh` runs `npm run catalog:check` as Gate 2b, and CI runs it as
  Gate 2c. This is a partial ISS-207/#113 contribution, not completion of its wider governance scope.
- README.md and AGENTS.md references were checked; this handoff did not rewrite either file. ISS-210/#115
  has local evidence recorded in the audit addendum and remains open until the PR merges.

**Local verification:** `npm ci`; baseline `npm run test` (89 files / 1,211 tests); regenerated and
checked the catalog; targeted catalog test (8 tests); post-change `npm run test` (90 files / 1,219
tests); `npm run typecheck`; `npm run lint`; `npm run test:integration` (46 files / 215 tests using
a fresh embedded PostgreSQL 19 database, S3rver, and an HTTP-only Mailpit stub); `npm run build`;
`bash -n scripts/verify.sh`; and `git diff --check` all passed. README.md and AGENTS.md link checks
also passed. Those integration service fallbacks do not establish CI parity with PostgreSQL 16,
MinIO, or Mailpit. The full `scripts/verify.sh` sequence has not been run; no browser-suite or visual
spot-check result is claimed. See the dated audit addendum for command-level evidence.
