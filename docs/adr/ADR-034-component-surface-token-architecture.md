# ADR-034: Component, Surface, and Token Architecture

- **Status:** Proposed — implemented by ISS-200…ISS-205 / ISS-210 as of 2026-12-08; formal acceptance is still the design-system owner's decision (spec §8.4 item 1). This ADR does not claim the migration is complete: ISS-204 (storefront screen-pack extraction) and ISS-205 (token adoption) remain open.
- **Date:** 2026-12-06
- **Amends:** [ADR-016](./ADR-016-design-tokens-theme.md) (design tokens and theme architecture). ADR-016's *intent* stands; its vocabulary and its "edit CSS variables in `globals.css`" consequence are superseded here.
- **Related:** `docs/specs/DESIGN-SYSTEM_SPEC.md` (the normative standard this ADR accepts), `docs/planning/DESIGN-SYSTEM-AUDIT.md` (evidence `DS-H01`…`DS-L03`), `docs/specs/THEMING_SPEC.md`, `docs/specs/PAGES_SPEC.md`, `docs/specs/ADMIN_SPEC.md`, ADR-030 (documentation sync), ISS-160 (Next 16 / Tailwind 4), ISS-161 (CSP), ISS-162 (ISR/CDN).

---

## Context

The repository advertises a "3-Layer Theming, Slot & Full-Screen Override Engine" where a merchant changes the look by supplying tokens, not editing components (`README.md:24-27`). The 2026-12-06 audit (`main@79aa8eb`) found the engine is structurally sound but the contract between its layers is not implemented:

- **Four incompatible token vocabularies.** ADR-016/Tailwind (`--background`, `--primary`, `--muted`), `globals.css` (`--bg-primary`, `--text-muted`, `--focus-ring`), theme presets (`--surface-page`, `--fg-muted`, `--brand-primary`), and live components (`bg-surface`, `text-primary-foreground`) are not supersets of one another. `--primary` is never defined, so `bg-primary` is invalid at computed-value time; `bg-primary-600` is used 22 times but never generated.
- **No adoption.** 1,240 hardcoded palette utilities across 68 TSX files; zero `var(--…)` references in TSX; the document shell hardcodes `bg-white text-zinc-900`. Switching the active preset changes no pixel.
- **Inert modes.** Presets emit `.dark { … }`, but no `dark` class, `data-theme`, or `data-mode` is ever applied; `setThemeId` has no consumer; the only mechanism is an inline `<style>` (a CSP/ISS-161 conflict).
- **No component layer.** 85 raw `<button>`, 125 `<input>`, 24 `<select>`, 16 `<table>`, 14 copies of one input class string, 14 page-local components; no shared atom set.
- **Partial surfaces.** 10 screen contracts exist and are wired, but only 2 have pack implementations and no portal surface (admin, account, auth, setup, error) has a contract; admin is a 148-line hardcoded shell across 28 files.
- **No governance.** No palette-class, token-completeness, contrast, component-manifest, or slot-usage gate; `ThemeLayoutConfig` has zero consumers.

Without a decision, each new page re-implements markup and re-adds hardcoded values, the token migration cost grows with every component, and the headline product promise stays false.

---

## Decision

Adopt **one token contract, one component taxonomy, and one surface/region contract**, defined normatively in `docs/specs/DESIGN-SYSTEM_SPEC.md` and enforced by CI gates.

### 1. Tokens: three tiers, one vocabulary

| Tier | Prefix | Consumer | Example |
|---|---|---|---|
| Primitive | `--ref-*` | presets only | `--ref-neutral-900` |
| Semantic | `--{family}-*` | components via Tailwind | `--surface-card`, `--fg-muted`, `--border-subtle` |
| Component | `--{component}-*` | one component | `--button-primary-bg` |

- Aliases flow component → semantic → primitive. Components never consume primitives or hex values.
- Every color emits a raw variable **and** an `-rgb` companion; Tailwind maps `rgb(var(--x-rgb) / <alpha-value>)` so `bg-surface-card/80` works. This is Tailwind v3-compatible today and survives the Tailwind 4 `@theme` migration later.
- Token families are fixed: color (surface, foreground, brand/action, status, border, focus/overlay, data/skeleton/chart), typography (family, size, leading, weight, tracking, prose), spacing, shape (radius, width, ring), elevation, motion, layout (container, gutter, header height, z-index), component geometry (control, card, table, badge, dialog, icon, avatar), and density.
- Styles are generated at build time from typed presets/packs into `src/themes/generated/themes.css`; `npm run theme:css -- --check` fails on staleness.

### 2. Modes: server attributes, no inline style, no flash

`<html>` carries `data-theme`, `data-mode` (`light|dark|system`), and `data-density` (`comfortable|compact`), rendered by the server from cookies. All preset/pack CSS is static and cacheable (ISS-162), CSP-safe (ISS-161), and flash-free (correct attributes in the first byte). `ThemeProvider` becomes a small switcher context only; it does not generate CSS or own the active theme. `dark:` variants are forbidden — mode is expressed by tokens.

### 3. Components: atom → molecule → organism

- `src/components/ui` (atoms), `patterns` (molecules), `blocks` (cross-domain organisms), `surfaces` (default screen/template implementations); existing domain folders remain and may import downward.
- Every component: typed prop contract, `variant`/`size`/`tone` instead of competing booleans, `cn()` class merge, forwarded rest props, `data-slot`/`data-state` hooks, native element first, visible focus ring, AA contrast, token-only styling, no server/DB/route imports.
- A visual decision used twice becomes a token; a UI unit used twice becomes a component. Promote on the second real use; deprecate with a one-release alias.
- Discovery is mandatory: `src/components/ui/manifest.ts` is the machine-readable inventory, `docs/specs/COMPONENT-CATALOG.md` is its generated catalog, and every UI task must name the closest existing entry before creating anything. `AGENTS.md`, the contributor guide, and the issue/PR templates point at all three.

### 4. Surfaces: contract + regions + states

- A surface owns layout, region order, and `ready|loading|empty|error|unauthorized` states; it does not fetch, authorize, or mutate. Routes keep data/auth/actions/redirects/metadata.
- Each surface declares ordered regions; a slot may replace a region but not reorder the page.
- Slots are a closed union with typed props, a real default component (not inline page markup), and at least one usage (or an explicit `reserved` annotation). `PromoBar` and `CartDrawer` are resolved under this rule.
- Admin, account, auth, setup, legal, and error surfaces get contracts at the same rigor as storefront screens.

### 5. Theme packs: tokens first, components optional

- A pack declares `schemaVersion`, `id`, `version`, `compatibility`, complete `light`/`dark` tokens, and optional typography/shape/elevation/motion/layout/slots/screens.
- Validation enforces required tokens, contrast, slot/screen keys, and compatibility. Invalid packs fall back to the default theme with a server warning.
- Packs cannot change routes, IA, business rules, authz, pricing, inventory, booking, legal content, consent, or statutory identity. Legal/checkout invariants are non-negotiable.

### 6. Governance

**Planned, not yet built (ISS-207).** `scripts/audit/design-system.ts` (to be run in `scripts/verify.sh`) will enforce: no palette classes, no raw interactive elements in `src/app/**` (allowlisted during migration), no `dark:`, no themeable inline styles, token completeness + contrast, generated-CSS freshness, component manifest coverage, slot usage, and surface size budgets. Gates land **warn-first**, then flip to **error** after migration. Today only the token/contrast unit suite, `theme:check`, `catalog:check`, and the per-stream tests exist, and none of the CLIs is wired into `scripts/verify.sh` or CI. PR review checklist and Definition of Done live in `DESIGN-SYSTEM_SPEC.md` §8.

---

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| Keep the four vocabularies and alias ad hoc | The aliases are exactly what already failed; two names for one role guarantee drift. |
| Adopt shadcn/ui wholesale (CSS + components) | Brings a visual layer and its own token names; conflicts with the pack contract and legal/checkout invariants. We borrow the background/foreground + radius *naming* convention only. |
| Adopt Radix Themes / Material / Carbon | Ships opinionated visuals and, for Carbon/Material, a large token surface we do not need. Use headless primitives (Radix) only where behavior is hard (dialog, popover, select, menu, tabs). |
| Tailwind 4 `@theme` immediately | Blocked by the Next 16 upgrade (ISS-160); the token contract is designed to migrate without renaming. |
| Inline `<style>` from the provider | CSP-hostile (ISS-161), uncacheable (ISS-162), and causes FOUC. Build-time CSS + server attributes is strictly better. |
| Runtime CSS-in-JS | Same CSP/caching problems, larger client bundle, no benefit for a fixed preset set. |
| Per-store multi-tenant branding now | Needs a data model and a CSS delivery design; out of scope (recorded in the spec's open decisions). |
| Build a full Storybook/Figma pipeline now | Premature; a gated `/dev/design` route and optional visual regression after the contract stabilizes are cheaper. |

---

## Consequences

### Positive

- One name per visual decision; presets/packs visibly drive the product without component edits, making the advertised feature true.
- CSP-safe, cacheable, flash-free theming; dark mode and density become real.
- Atoms remove the 14× input duplication and the 85-button drift; surfaces stop being 300-line pages.
- Theme packs can replace any declared surface/region, not 2 of 10 screens.
- A future agent can discover what exists before writing UI, so the migration is not undone by duplicate components.
- CI gates make the audit mechanically re-runnable and stop regression.

### Negative / costs

- A real migration: token unification, atom library, surface extraction, admin rewrite. Sequenced in `DESIGN-SYSTEM-AUDIT.md` §5 as Sprints 0–3; each step is its own PR with aliases retained until verified.
- Adds `clsx`, `tailwind-merge`, and `class-variance-authority` (small, MIT, no CSS). Radix only when an overlay is actually built.
- Generated CSS adds a build step (`theme:css`) and a freshness gate.
- Existing documentation (`THEMING_SPEC.md` inline-style examples, `tailwind.config.ts` comment, `README.md` WCAG claim) must change in the same release (ADR-030).

### Neutral

- The legacy root `ThemePreset.layout` field and page-composition values were removed under ISS-200. The §3.3 layout token family is exposed as `ThemePreset.layoutTokens`; section visibility/order belongs to typed screen/slot overrides and must not return as preset booleans.
- Breakpoints stay in `tailwind.config.ts` (Tailwind v3 has no variable breakpoints); they are the only non-token geometry allowed.

---

## Migration and rollback

1. **Expand** — add new tokens, `-rgb` companions, generated CSS; alias old CSS variables to new ones.
2. **Freeze** — palette/raw-element lint `warn`; new code follows the standard.
3. **Migrate** — atoms, then auth/admin (they contain invalid utilities), then admin surfaces, then storefront, then portal surfaces.
4. **Contract** — remove aliases, flip gates to `error`, delete or wire dead config.
5. **Verify** — `npm run verify`, theme matrix e2e, audit addendum with evidence.

Each step is a separate commit/PR; old classes and aliases remain until the step is verified. No big-bang rewrite and no intermediate state that renders worse than today. Rollback is reverting the step's PR; generated CSS is deterministic from presets, so a revert restores the prior CSS.

---

## Compliance

- **ADR-016** is amended, not deleted: its token *principle* remains; its vocabulary and editing model are replaced.
- **ADR-030 Doc-Touch Matrix** gains `docs/specs/DESIGN-SYSTEM_SPEC.md` and `docs/planning/DESIGN-SYSTEM-AUDIT.md` to the Theming/Slots/Screens row.
- **ADR-019 / ADR-028** apply unchanged: no finding is Verified without captured evidence.
- **ADR-032 legal governance** and the checkout/consent invariants are explicitly preserved by the pack/surface contract.
- **AGENTS.md** rule "never weaken tests, types, or lint to obtain a passing build" governs the gate rollout: gates start `warn` by decision, not by silencing failures.

---

## References

- Standard: `docs/specs/DESIGN-SYSTEM_SPEC.md`
- Audit: `docs/planning/DESIGN-SYSTEM-AUDIT.md`
- Amended: `docs/adr/ADR-016-design-tokens-theme.md`
- Related decisions: ADR-019 (evidence), ADR-028 (gates), ADR-030 (docs), ADR-032 (legal governance)
- External: Tailwind theme variables <https://tailwindcss.com/docs/theme>; shadcn/ui theming convention <https://ui.shadcn.com/docs/theming>; IBM Carbon token tiers <https://carbondesignsystem.com/elements/color/tokens/>; W3C DTCG format <https://tr.designtokens.org/format/>; Atomic Design <https://atomicdesign.bradfrost.com/chapter-2/>
