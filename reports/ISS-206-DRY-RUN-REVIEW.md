# command: review-only walkthrough of docs/prompts/COMPONENT_BUILD_PROMPT.md (no component built)
# revision: 6af03b5 (+dirty docs-only branch)
# runner: sandbox
# date: 2026-12-08T02:15:00.000Z
# exit: 0

# ISS-206 — COMPONENT_BUILD_PROMPT dry-run review

**Task:** run the rewritten [`docs/prompts/COMPONENT_BUILD_PROMPT.md`](../docs/prompts/COMPONENT_BUILD_PROMPT.md)
against a trivial atom, **review only**. No component is created by this document. The prompt is judged
by whether an agent following it would land in the right layer, name the right inventory entry, use
token names that exist, and report honest status.

**Revision:** `6af03b5` + this branch's docs changes (docs-only; no `src/` change).
**Reviewer:** ISS-206 implementer.
**Trivial atom chosen:** a divider/rule. It is the smallest realistic “add a component” request, has no
state, no data, no client boundary, and is already implemented — which is exactly what the no-duplicate
preflight must catch.

---

## 1. Walkthrough, step by step

| Prompt step | What the prompt tells the agent | What this dry run produced |
|---|---|---|
| Preamble (1) | Read the contributing guide, the spec §2–§5, the catalog | Three files named; all exist and link each other |
| Preamble (3) + Preflight (0) | Search the catalog by role **and synonym**, name the closest entry, say reuse/extend/new | Searching “divider”, “rule”, “hr” reaches **`Separator`** (atom, `src/components/ui/separator.tsx`) |
| Classify (1) | Token/atom/molecule/organism/surface/route | Atom: one element, no domain props |
| Classify (2) | Does it fetch/authorize/mutate? → route | No |
| Classify (3) | Second real use? | Yes — `AdminShell` uses `<Separator>` in three places, so promotion to `ui/` was correct rather than page-local |
| Classify (4) | Typed prop contract | `orientation?: "horizontal" \| "vertical"`, `decorative?: boolean` (renders `role="separator"`/`aria-orientation` only when semantic) |
| Classify (5) | Which tokens? | `border-subtle` and `border-width-control` (the component emits `border-t-control`/`border-l-control`); `border-width-1` is a different theme field and is not used |
| Classify (6) | Manifest entry fields | name/layer/file/purpose/whenToUse/whenNotToUse/status/ownerSurface/tokens/a11y/since — all present on the shipped entry (`ownerSurface: ["global"]`, nested in cards/lists/toolbars) |
| Implement (location) | `ui/` for atoms; `patterns/`/`blocks/` do not exist yet, create deliberately | Entry lives in `ui/`; the prompt's caveat is accurate |
| Implement (props) | `variant` mutually exclusive, `size` sm/md/lg, `tone`, `cn()` last, `...rest`, `asChild` when it can be a link | `Separator` has no variant/size/tone because it has no colour role — the prompt says “where relevant”, so the omission is correct rather than a deviation |
| Implement (utilities) | Use generated names; `border-border-default` valid, `bg-status-success` only with `text-fg-on-status` | The prompt's examples all resolve in `tailwind.config.ts`; the atom uses `border-subtle` and `border-control` |
| Implement (a11y) | Native first; decorative vs semantic; focus never removed | `!decorative` renders a real `<hr role="separator" aria-orientation>`; the decorative default is an `aria-hidden` `<div>`; no focusable content, so no ring needed |
| Implement (server/client) | Server by default | No `"use client"` |
| Test | Renders, variants, className merge, ref/rest, `data-slot` | `tests/unit/components/display.test.tsx` covers decorative default (`aria-hidden`, not an `<hr>`), semantic mode (`<hr role="separator" aria-orientation="horizontal">`), and vertical orientation; `data-slot` present in both paths |
| Manifest + catalog | Add entry, run `npm run catalog:build` | Entry exists; `npm run catalog:check` → `[catalog] OK` |

## 2. What the prompt got right

- **It would have prevented a duplicate.** The preflight plus the catalog search names `Separator`
  before any file is written, and the manifest rule (`atom-contract.test.ts` fails on a `ui/*.tsx` file
  with no entry, or a planned entry whose file exists) makes forgetting the inventory a red test.
- **Every utility named in the prompt exists.** A scripted check over the six prompts and both specs
  found 103 candidate utilities and **zero** invented token utilities; the only palette classes in the
  spec are in the §3.2 “this replaces that” migration table, where they belong.
- **The API conventions match the atoms in the tree**: `cn()` last, `...rest` forwarded, `data-slot`
  plus `data-state`, `type="button"` default, `loading` that blocks activation without unmounting
  (Button/IconButton both do this), `asChild` delegating to `clone-slot.ts`.
- **It does not overclaim status.** It requires `Verified / Implemented (unverified) / Failed /
  Blocked` and says `npm run verify` may be unavailable; nothing in the prompt implies the design-system
  gates run in CI (they do not — ISS-207).

## 3. What the dry run found (recorded, not fixed here)

1. **ClassName merge / `...rest` forwarding are not asserted for `Separator`.** The prompt's test list
   asks for them; `display.test.tsx` covers the three behaviours that matter for a divider (decorative,
   semantic, vertical) but not override ordering. Low severity, recorded for completeness.
2. **Two surface files have no manifest entry** (`src/components/surfaces/commerce-screen-defaults.tsx`,
   `src/components/surfaces/surface-state.tsx`). The prompt says “every file in `ui/`, `patterns/`,
   `blocks/`, `surfaces/` has an entry”; the gate that would enforce `surfaces/` is not the current
   `atom-contract` test (which covers `ui/` plus “every listed path exists”). ISS-210's integration
   owner owns the promotion; the prompt's stricter wording is the target, not today's gate.
3. **`Badge`'s docstring claims `asChild`** (`src/components/ui/badge.tsx:13`) but `BadgeProps` has no
   such prop. An agent
   following the prompt's “check the component before composing it” step would read the docstring and
   could clone a non-existent behaviour. The prompt says to copy `clone-slot.ts` “do not re-invent it”,
   which limits the damage; the docstring is out of ISS-206's edit scope and is logged in
   `DESIGN-SYSTEM-AUDIT.md` §16.
4. **`docs/planning/PROCESS-INTEGRATION.md` §12 does not exist**, so the ISS-206 acceptance criterion
   `AC-04` cannot be satisfied as written. The Verification block in the issue was executed instead;
   see `reports/ISS-206-LOCAL-EVIDENCE.md`.

## 4. Verdict

The prompt is **usable as written** for a trivial atom: it finds the existing component, refuses a
duplicate, names only utilities that exist, and demands evidence. It is **not** proof that every atom
complies: the missing override-ordering assertion and the two unmanifested surface files show the
difference between “the prompt requires it” and “the repo enforces it.” Those are recorded above and in
the audit addendum rather than silently patched, because fixing them is component work owned by
ISS-201/ISS-210, not a documentation rewrite.
