# Design System — Contributor Guide

**Start here for any UI change.** This page is the shortest path from "I was asked to build a
component/screen" to "I changed the right layer and did not duplicate anything."

Authoritative rules: [`docs/specs/DESIGN-SYSTEM_SPEC.md`](../specs/DESIGN-SYSTEM_SPEC.md).
Inventory: [`docs/specs/COMPONENT-CATALOG.md`](../specs/COMPONENT-CATALOG.md).
Decision: [ADR-034](../adr/ADR-034-component-surface-token-architecture.md).
Evidence: [`docs/planning/DESIGN-SYSTEM-AUDIT.md`](../planning/DESIGN-SYSTEM-AUDIT.md).

---

## 1. Read me first (the six-link chain)

| Order | Read | Why |
|---|---|---|
| 1 | `AGENTS.md` | operating rules and the Doc-Touch Matrix |
| 2 | this guide | how to find the right layer and avoid duplicates |
| 3 | `DESIGN-SYSTEM_SPEC.md` §2–§5 | the normative token/component/surface contract |
| 4 | `COMPONENT-CATALOG.md` | what already exists, by layer and role |
| 5 | `THEMING_SPEC.md` / `PAGES_SPEC.md` | the surface/slot you are changing |
| 6 | the nearest component + its test | the local pattern to follow |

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

| File | Role |
|---|---|
| `src/components/ui/manifest.ts` | machine-readable inventory; edited in the same PR as the component |
| `docs/specs/COMPONENT-CATALOG.md` | **generated** human-readable catalog; never hand-edit |

The catalog groups entries by layer (atom, molecule, organism, surface) and includes a
**Planned / not yet built** section. If a capability is listed there, do not build an ad-hoc version:
build the listed issue, or promote the capability with a new issue first.

Status meanings:

- `stable` — use it.
- `beta` — use with care; a migration is expected.
- `deprecated` — do not add new uses; see `replacedBy`.
- `planned` — not built; build the issue, not a duplicate.

Current state (2026-12-06): the atom library exists (`ISS-201`). `src/components/ui/` holds Button,
IconButton, Input, Textarea, Select, Checkbox, Radio, Switch, Label, Field, Card, Badge, Alert,
Spinner, Skeleton, Separator, VisuallyHidden, Money, the table primitives, EmptyState, ErrorState,
and PageHeader, each with a manifest entry and unit tests under `tests/unit/components/`. The domain
organisms and pages are **not** migrated yet (`ISS-202/203/204`), so they still show
`migration pending` in the catalog. A page-local control is allowed only for a first use and must be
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
6. **Do not build a `Later` capability** without an issue that promotes it in the capability map.

### Worked example

> Task: "Add a compact status pill to the admin orders list."

- Search catalog → `Badge` exists (`ISS-201`); `AdminStatusBadge` is planned (`ISS-203`).
- Do **not** add a second pill. Reuse `Badge` with a `tone`, or add the admin variant under
  `ISS-203`; the admin surface owns the status vocabulary.
- If a surface needs a shape `Badge` cannot express, record it as a promotion candidate in the issue
  — do not put it in `ui/` without a manifest entry.

---

## 5. Recipes

### 5.1 Add a token

1. Choose the tier: primitive (`--ref-*`) → semantic (`--{family}-*`) → component (`--{component}-*`).
2. Add it to `src/themes/types.ts` and every preset in `src/themes/presets.ts` (light **and** dark).
3. Emit the raw variable and its `-rgb` companion; map it in `tailwind.config.ts`.
4. Add the pair to the contrast test if it carries text or a meaningful boundary.
5. Run `npm run theme:css -- --check` (once `ISS-200` lands) and update spec §3.3.
6. Never add a token that duplicates an existing role under a different name.

### 5.2 Add an atom / molecule / organism

1. Classify with spec §2.1. If it fetches/authorizes/mutates, it is a route, not a component.
2. Place it in `ui/` (atom), `patterns/` (molecule), `blocks/` (organism).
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

1. Add the name to the closed union (`StorefrontSlotName` / `PortalSlotName`).
2. Add typed props (serializable; `on*` only for explicitly client slots).
3. Provide a real default component, not inline page markup.
4. Add a usage test: every declared slot has at least one `<StoreSlot>` usage or a `reserved` note.
5. Update spec §5.5 and `PAGES_SPEC.md`.

### 5.5 Add or import a theme pack

Follow `docs/prompts/THEME_EXTRACTION_PROMPT.md` and `THEME_IMPORT_PROMPT.md`. Tokens + light/dark +
contrast are mandatory. No inline `<style>`, no theme script, no `dark:` toggle.

### 5.6 Deprecate a component or token

1. Set `status: "deprecated"` and `replacedBy` in the manifest.
2. Keep a one-release alias and a `@deprecated` note.
3. Add a migration line to the catalog.
4. Remove only after the replacement has shipped in a release.

---

## 6. How theming actually works

- The server renders `<html data-theme="…" data-mode="light|dark|system" data-density="comfortable|compact">`
  from cookies.
- `src/themes/generated/themes.css` contains every bundled preset/pack block, with `color-scheme`.
- Tailwind maps `rgb(var(--token-rgb) / <alpha-value>)`, so `bg-surface-card/80` works.
- There is **no inline `<style>`** and **no theme script**. This is CSP-safe and flash-free.
- Precedence: pack tokens > preset tokens > default preset. Slot/screen overrides are
  last-registered-wins and validated.
- Mode is a token concern, not a `dark:` utility. Density overrides component geometry tokens.

Read spec §3.5–§3.6 before touching the provider or the generated CSS.

---

## 7. What CI enforces, and what review must catch

CI can detect:

- palette classes, hex, `dark:`, themeable inline styles;
- raw interactive elements in `src/app/**` (after migration);
- missing manifest entries, stale catalog, missing contrast pairs, orphan slots, size budgets;
- stale generated theme CSS.

CI **cannot** detect semantic duplication — a `PrimaryButton` that re-implements `Button`. That is a
review control: a UI PR must name the closest catalog entry and state reuse/extend/create. A PR that
cannot name one is rejected.

---

## 8. First-task checklist (paste into the issue/PR)

- [ ] I read the six items in §1.
- [ ] I searched the catalog by role and synonym; the closest existing component is: ______.
- [ ] I am reusing / extending / creating (circle one); if creating, why no existing component fits.
- [ ] My layer is: atom / molecule / organism / surface.
- [ ] Manifest entry added/updated; `npm run catalog:build` regenerated.
- [ ] Tokens only; no palette class, hex, `dark:`, or themeable inline style.
- [ ] States: default / hover / focus / active / disabled / loading / error as applicable.
- [ ] A11y: label, error association, keyboard, focus ring, contrast.
- [ ] Test added; `npm run verify` green (or CI green with the command recorded).
- [ ] Docs updated per ADR-030.

---

## 9. Where decisions live

| Question | File |
|---|---|
| What are the rules? | `docs/specs/DESIGN-SYSTEM_SPEC.md` |
| What exists? | `docs/specs/COMPONENT-CATALOG.md` (generated) |
| Why was this decided? | `docs/adr/ADR-034-component-surface-token-architecture.md` |
| What is broken / planned? | `docs/planning/DESIGN-SYSTEM-AUDIT.md` (`DS-*`) |
| What work is queued? | `docs/planning/ISSUES.md`, `EPICS.md` (`EPIC-014`) |
| How do I run the audit? | `docs/planning/AUDIT-PROCEDURE.md` §1.7 |
| How do I generate a theme/screen? | `docs/prompts/*` |

When code and the catalog disagree, regenerate the catalog and fix the manifest. When code and the
spec disagree, the spec wins and the code is the finding.
