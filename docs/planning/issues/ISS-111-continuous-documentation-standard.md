# ISS-111: Establish ADR-030 Continuous Documentation Standard & Reconcile Stale/Empty Docs

- **Status**: Done
- **Epic**: `EPIC-010`
- **Priority**: P2 (Medium)
- **Labels**: `documentation`, `governance`, `architecture`
- **Subsystem**: `docs/`, `AGENTS.md`, `docs/adr/`, `docs/prompts/`

## Problem & Audit Evidence
As the codebase evolved through 19 batches (adding 3-tier RBAC, Booking Engine, Jitsi video/voice, Generic LLM provider, background sweep jobs, and 3-layer theming), several sections of `docs/` drifted:
1. Six empty directories exist on disk (`docs/domains/`, `docs/design-system/`, `docs/screens/`, `docs/security/`, `docs/testing/`, `docs/operations/`).
2. `docs/prompts/` has early prompt templates that do not reflect the current `store.config.ts`, `ThemeProvider`, or `messages/*.json` catalogs.
3. `docs/architecture/ARCHITECTURE.md` and `DOMAIN-MAP.md` do not mention the Booking Engine or Collaborator isolation.
4. AI coding agents lack an enforceable rule requiring doc updates alongside code changes.

## Scope & Implementation Plan
1. **Adopt ADR-030 (`docs/adr/ADR-030-continuous-documentation-sync.md`)**:
   - Formulate the rule: *Code changes without corresponding documentation updates are considered incomplete and violate the Definition of Done.*
   - Define the mandatory **Doc-Touch Matrix**.
2. **Update Agent Operating Rules**:
   - Update `AGENTS.md` and `docs/agent-workflow/WORKFLOW.md` with the Doc-Touch Matrix checklist.
3. **Populate and Clean Up `docs/`**:
   - Fill `docs/domains/` with domain contracts (`booking.md`, `identity-auth.md`, `collaborators.md`, `payments.md`, `ai-deliverables.md`, `catalog-inventory.md`).
   - Fill `docs/security/SECURITY.md` (RBAC boundaries, collaborator revenue opacity, MFA drift tolerance, webhook replay protection).
   - Fill `docs/operations/OPERATIONS.md` (cron requirements, ports, backup/seed workflows).
   - Remove obsolete empty directories if fully covered by `docs/specs/` and `docs/agent-workflow/`.
4. **Reconcile `docs/prompts/`**:
   - Update `STEP_1_GENERATE_COMMERCE_SCREENS_PROMPT.md`, `STEP_2_INTEGRATE_WITH_COMMERCE_STARTER_PROMPT.md`, `THEME_EXTRACTION_PROMPT.md`, and `THEME_IMPORT_PROMPT.md` to reference current on-disk paths, types, and theme providers.
5. **Update Architecture Overviews**:
   - Update `docs/architecture/ARCHITECTURE.md` and `docs/architecture/DOMAIN-MAP.md`.

## Acceptance Criteria
- [x] `docs/adr/ADR-030-continuous-documentation-sync.md` exists and is indexed in `docs/adr/README.md`.
- [x] `AGENTS.md` contains the explicit Doc-Touch Matrix.
- [x] Zero empty directories remain under `docs/`.
- [x] Domain specifications in `docs/domains/` accurately reflect on-disk schemas and services. (Structure + topic spot-check; see audit note.)
- [x] All 4 prompt files in `docs/prompts/` are accurate, self-contained, and tested against current exports. (Referenced exports/scripts verified on disk; see audit note.)
- [x] `docs/architecture/DOMAIN-MAP.md` includes `booking`, `collaborators`, `themes`, and `llm-config`.

## Verification
~~~bash
# Verify no empty directories under docs/
find docs -type d -empty | wc -l # must output 0
# Verify ADR indexing
grep -q "ADR-030" docs/adr/README.md
~~~

## Audit & Evidence — 2026-12-03 (tracker reconciliation)

Status corrected Open → Done; the file was stale (EPIC-010 checklist already marked this `[x]`).

Environment: Arena sandbox (Linux). Static/doc-level verification only (no code touched).

Commands executed:
- `find docs -type d -empty | wc -l` → `0`
- `grep -q "ADR-030" docs/adr/README.md` → exit 0 (indexed at README.md:36, state "Accepted")
- `ls docs/domains/ docs/security/` → 6 domain contracts + SECURITY.md present

Results:
- AC1: PASS — ADR-030 exists and is indexed.
- AC2: PASS — AGENTS.md contains the Doc-Touch Matrix table and the same-commit sync rule.
- AC3: PASS — zero empty directories under `docs/` (ran today).
- AC4: PASS (spot-check) — `docs/domains/` holds booking, catalog-inventory, collaborators,
  identity-auth, payments, ai-deliverables; `docs/security/SECURITY.md` present.
- AC5: PASS (reference check) — all 4 prompt files reference current architecture, and every
  export/script they cite was verified on disk today: `registerCommerceScreensPack`
  (screen-registry.tsx:76, re-exported through `@/themes`), `@/themes/slot-contracts`
  (slot-contracts.ts exists), `theme:import` + `screens:import` (package.json:30-31).
  Prompts even reflect the live ISS-104 status.
- AC6: PASS — DOMAIN-MAP.md matches booking/collaborators/themes/llm-config (5 matches today).

Limitations:
- AC4/AC5 verified by structure and reference checks, not by an exhaustive line-by-line
  content audit against the schema.
