# Design System — Contributor Guide

**Start here for any UI change.** This page is the shortest path from "I was asked to build a
component/screen" to "I changed the right layer and did not duplicate anything."

Authoritative rules: [`docs/specs/DESIGN-SYSTEM_SPEC.md`](../specs/DESIGN-SYSTEM_SPEC.md).
Inventory: [`docs/specs/COMPONENT-CATALOG.md`](../specs/COMPONENT-CATALOG.md).
Decision: [ADR-034](../adr/ADR-034-component-surface-token-architecture.md).
Evidence: [`docs/planning/DESIGN-SYSTEM-AUDIT.md`](../planning/DESIGN-SYSTEM-AUDIT.md).

---

## 1. Read me first (the six-link chain)

| Order | Read                                | Why                                              |
| ----- | ----------------------------------- | ------------------------------------------------ |
| 1     | `AGENTS.md`                         | operating rules and the Doc-Touch Matrix         |
| 2     | this guide                          | how to find the right layer and avoid duplicates |
| 3     | `DESIGN-SYSTEM_SPEC.md` §2–§5       | the normative token/component/surface contract   |
| 4     | `COMPONENT-CATALOG.md`              | what already exists, by layer and role           |
| 5     | `THEMING_SPEC.md` / `PAGES_SPEC.md` | the surface/slot you are changing                |
| 6     | the nearest component + its test    | the local pattern to follow                      |

If you skip step 4, you will almost certainly duplicate something.

---

## 2. The system in one page

```
Route (page.tsx)                 data · auth · actions · redirects · metadata
  └─ Surface (screen/template)   layout · region order · contract · states
       └─ Region (slot)          replaceable area with typed props
            └─ Organism          section-level UI, domain-agnostic props
                 └─ Molecule     one interaction/unit
                      └─ Atom    one element
                           └─ Token   visual decision
```

**Hard rules**

1. A lower layer never imports a higher layer. Atoms/molecules/organisms must not import
   `@/modules/*`, `@/app/*`, `@/infrastructure/*`, `server-only`, env, or the DB.
2. Only a route fetches, authorizes, mutates, or redirects.
3. Only a surface composes regions into a page layout.
4. Only a theme pack replaces a surface or region. Components never read a theme object to decide layout.
5. A visual decision used twice is a token; a UI unit used twice is a component.
6. Components consume tokens through Tailwind utilities. No palette classes, hex, `dark:`, or
   themeable `style={{}}`.

---

## 3. What already exists

Two files, one source:

| File                              | Role                                                               |
| --------------------------------- | ------------------------------------------------------------------ |
| `src/components/ui/manifest.ts`   | machine-readable inventory; edited in the same PR as the component |
| `docs/specs/COMPONENT-CATALOG.md` | **generated** human-readable catalog; never hand-edit              |

The catalog groups entries by layer (atom, molecule, organism, surface) and includes a
**Planned / not yet built and inline notes** section. A build candidate needs its listed issue (or a
new promotion issue); an `inline only` note documents current composition and is not a request to
extract a standalone component.

Status meanings:

- `stable` — use it.
- `beta` — use with care; a migration is expected.
- `deprecated` — do not add new uses; see `replacedBy`.
- `planned` — not built; build the issue, not a duplicate.

Bune Lite: 92 built entries across 89 `.tsx` files (23 atoms, 26 molecules, 33 organisms,
10 surfaces). The five planned notes are four candidates and one inline-only note. No manifest
entry remains classified as palette migration pending. This does **not** prove every state, density
or focus contrast. Reuse `Button` (`accent` for the lead action), `Money`, `ProductCardSlot` and
`ProductPhoto` before making another sales tile or media well. The route supplies only validated
public fields. A missing photo is not permission to substitute another SKU or a reference image.
The atom library (`ISS-201`) and admin/storefront compositions exist; consult the generated catalog
for the actual status of each entry. A page-local control is allowed only for a first use and must be
promoted (or deleted) on the second use.

---

## 4. Before you build anything: the no-duplicate preflight

Answer these before writing code. Paste the answers into the issue/PR.

1. **Search by role, not just name.** Search the catalog for the job: "primary action", "text field",
   "empty list", "page header", "status pill". Also search synonyms (`Button`/`Action`,
   `Badge`/`Pill`/`Status`, `Modal`/`Dialog`/`Sheet`).
2. **Name the closest existing component.** If there is none, say so explicitly.
3. **Choose reuse, extend, or create.**
   - Reuse: import the existing component.
   - Extend: add/inspect a `variant`, `size`, `tone`, or slot on the existing component.
   - Create: only when nothing covers the role; classify the layer first.
4. **If create, add the manifest entry first** (name, layer, file, purpose, whenToUse,
   whenNotToUse, status, ownerSurface, tokens, a11y, since).
5. **Add a test and regenerate the catalog:** `npm run catalog:build`.
   Native file inputs are a dated audit allowlist exception until a generic
   file-dropzone atom exists; reuse `CatalogImportWizard` for catalog import
   instead of creating a second import component.
6. **Do not build a `Later` capability** without an issue that promotes it in the capability map.

### Worked example

> Task: "Add a compact status pill to the admin orders list."

- Search the catalog by role and synonym → `AdminStatusBadge` already exists as a stable atom; it
  maps admin status vocabulary onto `Badge`, the shared visual pill.
- Reuse `AdminStatusBadge` with the route's real status (for example `status="fulfilled"`). The
  existing contract maps known statuses and falls back to neutral for unknown values; its unit test
  already covers both cases.
- Do **not** create `StatusPill`, a second admin pill, or a new `Badge` variant. Extend the shared
  status map only when a real status is missing. Dry-run result: reuse `AdminStatusBadge`; no new
  component, manifest entry, or catalog row.

---

## 5. Recipes

### 5.1 Add a token

1. Choose the tier: primitive (`--ref-*`) → semantic (`--{family}-*`) → component (`--{component}-*`).
2. Add it to `src/themes/types.ts` and every preset in `src/themes/presets.ts` (light **and** dark).
3. Emit the raw variable and its `-rgb` companion; map it in `tailwind.config.ts`.
4. Add the pair to the contrast test if it carries text or a meaningful boundary.
5. Run `npm run theme:css` then `npm run theme:check`, and update spec §3.3 if the vocabulary changed.
6. Never add a token that duplicates an existing role under a different name.

### 5.2 Add an atom / molecule / organism

0. Preflight: search `docs/specs/COMPONENT-CATALOG.md` by role and synonym and name the closest
   entry. Reuse it, extend it (variant/size/tone/slot), or state why nothing fits — a new file is the
   last option, not the first. The runnable version of this recipe is
   [`docs/prompts/COMPONENT_BUILD_PROMPT.md`](../prompts/COMPONENT_BUILD_PROMPT.md).
1. Classify with spec §2.1. If it fetches/authorizes/mutates, it is a route, not a component.
2. Put it in the established `src/components/` area that owns the role. Shared atoms live under
   `ui/`; molecule/organism files use the existing domain or surface folders. Do not create new
   `patterns/` or `blocks/` directories just to mirror a layer name.
3. API: `variant`/`size`/`tone`, boolean state props mapped to ARIA/data attrs, `asChild` for a single
   child, `cn()` merge, forwarded rest. Copy an existing atom: `src/components/ui/button.tsx` for CVA
   variants, `field.tsx` for id/ARIA ownership, `card.tsx` for explicit subcomponents.
4. Tokens only. Native element first. Visible focus. Labels/errors/keyboard/AA.
5. Server by default; `"use client"` only for state/effects/handlers/browser APIs.
6. Add a test and a manifest entry; run `npm run catalog:build`.
7. Split at 250 lines.

### 5.3 Add a surface

1. Define the contract: `locale`, `data`, `actions`, `slots`, `state`, `density`.
2. Declare ordered regions; a slot may replace a region but not reorder the page.
3. Implement `ready`/`loading`/`empty`/`error`/`unauthorized` where applicable.
4. Set `data-surface`, `data-state`, `data-density`.
5. Do not fetch/authorize; the route passes serializable props + typed actions.
6. Add a contract test with fixture props and slot overrides.

### 5.4 Add a slot

1. Add the name to the closed union (`StorefrontSlotName`; `PortalSlotName` does not exist yet and
   would have to be introduced deliberately as a contract change).
2. Add typed props (serializable; `on*` only for explicitly client slots).
3. Provide a real default component, not inline page markup.
4. Add a usage test: every declared slot has at least one `<StoreSlot>` usage or a `reserved` note.
5. Update spec §5.5 and `PAGES_SPEC.md`.

### 5.5 Add or import a theme pack

**Reference-to-pack rule:** supplied pages are approved visual targets. Inventory every capture, group related pages into design families, and build a pack to recreate as much of their visual composition as current stack contracts allow. A filename is not an instruction to create a route or feature. Map all families to existing surfaces first; document unsupported regions and accepted deviations. Custom compositions (for example, an approved landing screen) may use supported slot/screen contracts. Bespoke flows such as onboarding are exceptions only when explicitly scoped by the product brief. The stack wins: keep route, domain behavior, authz, data boundaries and governed legal content stack-owned. Feature gaps are evaluation candidates; upstream decides shared support, and downstream-only work carries downstream risk.

For a visual reference, first follow the reusable [`THEME-REFERENCE-WORKFLOW.md`](THEME-REFERENCE-WORKFLOW.md)
and copy [`THEME-VISUAL-SPEC-TEMPLATE.md`](../templates/THEME-VISUAL-SPEC-TEMPLATE.md) to a per-theme
planning spec. Then follow [`THEME_EXTRACTION_PROMPT.md`](../prompts/THEME_EXTRACTION_PROMPT.md) and
[`THEME_IMPORT_PROMPT.md`](../prompts/THEME_IMPORT_PROMPT.md) (screens:
[`STEP_1`](../prompts/STEP_1_GENERATE_COMMERCE_SCREENS_PROMPT.md) →
[`STEP_2`](../prompts/STEP_2_INTEGRATE_WITH_COMMERCE_STARTER_PROMPT.md)). Tokens + light/dark +
contrast are mandatory; a valid pack alone is not visual-fidelity evidence. The pack shape is the shipped one in `src/themes/pack-loader.ts`
(`name`, `version`, `description?`, `author?`, `preset?`, `slots?`); there is no `schemaVersion`,
`compatibility`, or `fonts` field yet. `theme:import` validates only — the pack is visible only after it
is added to `BUNDLED_THEME_PACKS`/`BUNDLED_THEME_PRESETS`/`BUNDLED_THEME_OPTIONS` and CSS is regenerated.
No inline `<style>`, no theme script, no `dark:` toggle.

The bundled `bune-retail` pack is the shipped worked example of a full-reference preset plus one slot
override (`HeroSection`). Its spec at `docs/planning/BUNE-RETAIL-VISUAL-SPEC.md` shows the evidence,
token map, stack-fit and deviation register expected before a pack is implemented.

### 5.6 Deprecate a component or token

1. Set `status: "deprecated"` and `replacedBy` in the manifest.
2. Keep a one-release alias and a `@deprecated` note.
3. Add a migration line to the catalog.
4. Remove only after the replacement has shipped in a release.

---

## 6. How theming actually works

- The server renders `<html data-theme="…" data-mode="light|dark|system" data-density="comfortable|compact">`
  from the deployment and validated cookies. `bune-retail` pins the preset on every localized
  route and limits the provider allowlist, without pinning mode or density. `THEME_PACKS=none`
  starts a pack-free process; check both that and the Bune default after changing shared controls.
- For inverse surfaces override both foreground and background for each interaction, or explicitly
  retain a compatible pair. Test `:active` after moving off the control as well as while hovering.
  Run `npx playwright test tests/e2e/storefront-lite*.spec.ts` with the [Lite fixtures](./SANDBOX-TOOLCHAINS.md#bune-lite-storefront-checks).
  Check focus after the opener disappears, phone stacking and that savings never cover the photo.
- `src/themes/generated/themes.css` contains every bundled preset/pack block, with `color-scheme`.
- Keep Montserrat sources relative in `src/app/globals.css`; absolute `/fonts/` URLs bypass the
  build hash. After changing fonts, build and run `npx playwright test tests/e2e/storefront-lite-fonts.spec.ts`
  on the local Bune app. Check a returning visitor with the [previous font cache](../planning/BUNE-RETAIL-VISUAL-SPEC.md#113-lite-implementation-and-comparison) too.
- Tailwind maps `rgb(var(--token-rgb) / <alpha-value>)`, so `bg-surface-card/80` works.
- There is **no inline `<style>`** and **no theme script**. This is CSP-safe and flash-free.
- Precedence: pack tokens > preset tokens > default preset. Slot/screen overrides are
  last-registered-wins and validated.
- Mode is a token concern, not a `dark:` utility. Density overrides component geometry tokens.

Read spec §3.5–§3.6 before touching the provider or the generated CSS.

---

## 7. What CI enforces, and what review must catch

The current component-specific gates enforce:

- `tests/unit/components/atom-contract.test.ts` checks the atom-library import boundary, palette/hex,
  `dark:`, and inline-style rules under `src/components/ui/`;
- `tests/unit/component-catalog.test.ts` checks manifest metadata, every `src/components/**/*.tsx`
  path, token-mode honesty, planned/built disjointness, required guide/template links, and exact
  generated-file freshness;
- `npm run catalog:check` checks the generated artifact directly; it is Gate 2b in
  `scripts/verify.sh` and an explicit Gate 2c step in `.github/workflows/ci.yml`.

`npm run audit:design-system -- --error` is Gate 2c: it audits palette classes, raw app controls,
`dark:`, themeable inline styles, and surface-size budgets. Existing migration debt is explicit and
count-bounded in `scripts/audit/design-system-allowlist.json`; new violations fail. Token/contrast,
catalog, and slot gates remain in their existing tests and gates. CI **cannot** detect semantic
duplication — a `PrimaryButton` that re-implements `Button`. That is a review control: a UI PR must
name the closest catalog entry and state reuse/extend/create. A PR that cannot name one is rejected.

---

## 8. First-task checklist (paste into the issue/PR)

- [ ] I read the six items in §1.
- [ ] I searched the catalog by role and synonym; the closest existing component is: ______.
- [ ] I am reusing / extending / creating (circle one); if creating, why no existing component fits.
- [ ] My layer is: atom / molecule / organism / surface.
- [ ] Manifest entry added/updated; `npm run catalog:build` regenerated and `npm run catalog:check` passes.
- [ ] Tokens only; no palette class, hex, `dark:`, or themeable inline style.
- [ ] States: default / hover / focus / active / disabled / loading / error as applicable.
- [ ] A11y: label, error association, keyboard, focus ring, contrast.
- [ ] Test added; `npm run verify` green (or CI green with the command recorded).
- [ ] Docs updated per ADR-030.

---

## 9. Where decisions live

| Question                                 | File                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------- |
| What are the rules?                      | `docs/specs/DESIGN-SYSTEM_SPEC.md`                                                                |
| What exists?                             | `docs/specs/COMPONENT-CATALOG.md` (generated)                                                     |
| Why was this decided?                    | `docs/adr/ADR-034-component-surface-token-architecture.md`                                        |
| What is broken / planned?                | `docs/planning/DESIGN-SYSTEM-AUDIT.md` (`DS-*`)                                                   |
| What work is queued?                     | `docs/planning/ISSUES.md`, `EPICS.md` (`EPIC-014`)                                                |
| How do I run the audit?                  | `docs/planning/AUDIT-PROCEDURE.md` §1.7                                                           |
| How do I generate a theme/screen?        | `docs/prompts/THEME_*`, `STEP_*`                                                                  |
| How do I add/change one component?       | `docs/prompts/COMPONENT_BUILD_PROMPT.md`                                                          |
| What is actually shipped vs. contracted? | `docs/specs/THEMING_SPEC.md` §1.1 (ISS-204 defaults/slots implemented; pack coverage is separate) |

When code and the catalog disagree, regenerate the catalog and fix the manifest. When code and the
spec disagree, the spec wins and the code is the finding.
