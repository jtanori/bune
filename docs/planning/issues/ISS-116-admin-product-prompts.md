# ISS-116: Admin Product "Prompts" Tab (local templates)

- **Status**: Open
- **Epic**: `EPIC-011`
- **Priority**: P2
- **Depends on**: ISS-117 Phase 1 (product edit screen/tab container)
- **Labels**: `admin`, `content`, `ai`

## Problem

Merchants want AI-assisted copy/media prompt drafts per product, but the starter must not add
DB-backed prompt templates or make LLM calls from the admin UI in v1.

## Scope

1. Add a `Prompts` tab to the ISS-117-P1 product edit screen (no layout surgery; tab container already required there).
2. Render prompt drafts generated locally from product fields (title, description, attributes, productType)
   using static templates in `src/modules/ai-deliverables/prompts.ts` or a dedicated local template module.
3. Copy-to-clipboard buttons; optional "download .txt".
4. No persistence, no LLM call, no new tables, no external network.
5. RBAC: `catalog:manage` required server-side for the page/action; admin-only surfaces.

## Acceptance Criteria

- [ ] Prompts tab renders deterministic drafts for a product; copy works.
- [ ] No network/LLM call; no new DB tables or migrations.
- [ ] Capability check on the page and any action (server-side, not layout-only).
- [ ] Unit test for the prompt builder (stable output, includes attributes/options).
- [ ] i18n keys in both locales; docs touched per ADR-030 (`docs/specs/ADMIN_SPEC.md` once created by ISS-117, PAGES_SPEC).

## Explicitly deferred

DB-backed templates, prompt history, LLM prompt enhancement, direct media generation.
