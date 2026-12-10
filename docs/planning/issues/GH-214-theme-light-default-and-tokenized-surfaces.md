# GH-214 — Light default + tokenized regular-page surfaces — implementation plan

> **Plan, not a status mirror.** GitHub issue [#214](https://github.com/jtanori/com/issues/214)
> is the record for scope and acceptance criteria. This file is the step-by-step
> implementation plan and is updated only while #214 is open (ADR-037).

- **Issue:** #214
- **Priority:** P1 — visible storefront defect
- **Subsystem:** `src/lib/theme-cookie.ts`, `src/themes`, `src/app/[locale]`,
  `src/components/sections`, `tailwind.config.ts`, `docs/specs`
- **Depends on:** none
- **Blocks:** consistent light storefront; design-system palette-debt cleanup

## 1. Outcome

With no theme cookie, the storefront renders **light** even when the operating
system prefers dark. An explicit `commerce_theme_mode=dark` still produces a
coherent dark page. The six regular-page components stop using hardcoded palette
classes and use semantic surface/text/border tokens.

## 2. Root cause (verified)

| #   | Fact                                                                                       | Evidence                                                                                        |
| --- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| 1   | `:root` is light, not dark                                                                 | `src/themes/generated/themes.css` 3–6 (`--surface-page:#ffffff`)                                |
| 2   | A trailing `@media (prefers-color-scheme: dark)` block overrides the `system` mode to dark | `src/themes/generated/themes.css` 2165–2168 (`--surface-page:#0a0a0a`)                          |
| 3   | No cookie resolves to `system`                                                             | `src/lib/theme-cookie.ts` 67                                                                    |
| 4   | The server renders `data-mode` from the cookie                                             | `src/app/[locale]/layout.tsx` 104–108                                                           |
| 5   | `body` consumes `--surface-page`                                                           | `src/app/globals.css` 25–32                                                                     |
| 6   | The featured grid and contact content have no background, so they inherit the dark body    | `src/app/[locale]/page.tsx` 101–170; `src/components/sections/contact-content.tsx` 70           |
| 7   | Sections with `bg-white`/`bg-zinc-50` stay light, producing the patchwork                  | `hero-section.tsx` 13; `featured-categories.tsx` 28; `trust-strip.tsx` 14; `brand-story.tsx` 13 |
| 8   | There is no storefront mode toggle; `setMode` has no consumer                              | `src/themes/theme-provider.tsx` 55–60                                                           |
| 9   | The spec currently says default `system`                                                   | `docs/specs/DESIGN-SYSTEM_SPEC.md` 488–529                                                      |
| 10  | The six files are allowlisted palette debt                                                 | `scripts/audit/design-system-allowlist.json`                                                    |

**Conclusion:** the dark background is not the `:root` default. It is the
`system` default plus the OS dark preference. The half-migrated sections make it
look like “regular pages are dark.”

## 3. Decision

**Default the app to `light`; keep `dark` and `system` as explicit cookie
values; tokenize the six regular-page components.**

- `resolveThemeSettings` returns `light` when `cookies.mode` is absent or invalid.
- An explicit `commerce_theme_mode=dark` or `system` still wins.
- Update the spec and tests to record the new default.
- Replace hardcoded palette classes in the six named files with semantic tokens.
- Remove the six allowlist entries only after the files are clean.

Rejected: keep `system` as the default and finish the full dark migration. It is
larger, keeps the broken default for every dark-OS visitor, and there is no
toggle to escape it.

## 4. Exact token replacements

Use the tokens defined in `tailwind.config.ts` and
`docs/specs/DESIGN-SYSTEM_SPEC.md` §3.3. Do not introduce new tokens.

| Surface / class today                                | Replacement                                                                        |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `bg-white` on cards                                  | `bg-surface-card`                                                                  |
| `bg-zinc-50` on section bands                        | `bg-surface-muted`                                                                 |
| `bg-zinc-100` on image placeholders                  | `bg-surface-muted`                                                                 |
| `bg-zinc-900` on the hero/brand-story inverse panels | `bg-surface-inverse`                                                               |
| `text-zinc-900`                                      | `text-fg-default`                                                                  |
| `text-zinc-600` / `text-zinc-500`                    | `text-fg-muted`                                                                    |
| `text-zinc-400` on light surfaces                    | `text-fg-subtle`                                                                   |
| `text-zinc-400` / `text-white` on inverse panels     | `text-fg-inverse` (add a contrast assertion for the `surface-inverse` pair)        |
| `border-zinc-100` / `border-zinc-200`                | `border-border-subtle`                                                             |
| `hover:border-zinc-900`                              | `hover:border-border-strong`                                                       |
| `bg-emerald-50 text-emerald-700` stock badge         | `bg-status-success-bg text-status-success-fg`                                      |
| `bg-red-50 text-red-700` stock badge                 | `bg-status-error-bg text-status-error-fg`                                          |
| `bg-emerald-50/amber-50` contact banners             | `bg-status-success-bg` / `bg-status-warning-bg` with the matching fg/border tokens |
| `from-zinc-50 to-white` hero gradient                | `from-surface-muted to-surface-page`                                               |

Files:

1. `src/app/[locale]/page.tsx` — FeaturedGrid fallback section, headings,
   subtitle, “view all” link, card border/background, image placeholder, title,
   price, description, stock badges, divider.
2. `src/components/sections/hero-section.tsx` — gradient, inverse card, all text.
3. `src/components/sections/featured-categories.tsx` — card background and text.
4. `src/components/sections/trust-strip.tsx` — band background and text.
5. `src/components/sections/brand-story.tsx` — inverse background and text.
6. `src/components/sections/contact-content.tsx` — outer background, heading,
   subtitle, banners, form card, errors, labels.

Search each file for **color utilities only**: `bg-white` plus
`bg-(zinc|gray|slate|emerald|amber|red)-`, `text-white` plus
`text-(zinc|gray|slate|emerald|amber|red)-`, and
`border-(zinc|gray|slate|emerald|amber|red)-`. Replace all color matches, not
just the examples. Do **not** replace typography (`text-xs`, `text-4xl`) or
border geometry (`border-t`, `border-2`) utilities. `bg-brand-*`,
`bg-action-*`, and `bg-status-*` are already semantic and stay.

## 5. Implementation phases

### Phase 0 — reproduce with a failing test

- Extend `tests/e2e/theme-token-contract.spec.ts`:
  - `test.use({ colorScheme: "dark" })`, clear `commerce_theme_mode`, open `/en`.
  - Assert `html[data-mode="light"]`, body `background-color: rgb(255, 255, 255)`.
  - Assert the featured section and contact page backgrounds are light.
  - Keep a separate case with the dark cookie asserting a coherent dark surface.
- Run it before the fix to capture the red state (evidence).

### Phase 1 — change the default

- `src/lib/theme-cookie.ts`:
  - `mode: isThemeMode(cookies.mode) ? cookies.mode : "light"`.
  - Keep `isThemeMode` accepting `light|dark|system`.
- Unit tests: `tests/unit/theme-cookie.test.ts` (or the existing token test):
  no cookie → light; `light`/`dark`/`system` preserved; invalid → light.
- Update `docs/specs/DESIGN-SYSTEM_SPEC.md` §3.5 table and the generated-CSS
  example text (“default light; `system` is explicit”).
- Update `docs/specs/THEMING_SPEC.md` default-mode section.
- If the spec has a test asserting `"system"` as the default
  (`tests/unit/design-tokens.test.ts` 368–391), update it to the new contract.

### Phase 2 — tokenize the six components

- Apply the replacements in §4 file by file.
- Keep the section structure, spacing, and responsive classes unchanged; this is
  a token migration, not a redesign.
- Do not add `dark:` variants. The tokens already resolve per mode.
- Check the inverse panels for contrast (`surface-inverse` / `fg-inverse`); the
  design-token contrast test must remain green.

### Phase 3 — remove the allowlist entries

- Remove the six entries from `scripts/audit/design-system-allowlist.json`
  (the ones whose reason is “Legacy surface palette migration; owned by
  ISS-204/205” for these files).
- Run `npm run audit:design-system -- --error` until it passes.
- If a palette class remains for a legitimate reason, replace it rather than
  adding a new allowlist entry.

### Phase 4 — E2E and visual evidence

- `npm run test:e2e -- tests/e2e/theme-token-contract.spec.ts`.
- Add `colorScheme: "dark"` and `colorScheme: "light"` matrix cases:
  no cookie → light; dark cookie → dark; system cookie + dark OS → dark;
  invalid cookie → light.
- Capture screenshots for `/en` and `/en/contact` in both modes in the PR
  evidence (not committed unless the repo already stores screenshots).

### Phase 5 — docs and audit

- `docs/specs/DESIGN-SYSTEM_SPEC.md` §3.5, `docs/specs/THEMING_SPEC.md`,
  `docs/specs/PAGES_SPEC.md` (home/contact surfaces),
  `docs/planning/DESIGN-SYSTEM-AUDIT.md` (palette debt closed).
- If a section component changes its public props or adds a component, update
  `src/components/ui/manifest.ts` and `docs/specs/COMPONENT-CATALOG.md`, then run
  `npm run catalog:build` and `npm run catalog:check`.

## 6. Test matrix

| Layer  | Test                              | Asserts                                                                                                                 |
| ------ | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Unit   | theme-cookie / design-token tests | Default light; explicit light/dark/system preserved; invalid → light; generated CSS still has light/dark/system blocks. |
| Unit   | contrast tests                    | `surface-inverse`/`fg-inverse`, `surface-card`/`fg-default`, `surface-muted`/`fg-default` pass in light and dark.       |
| E2E    | `theme-token-contract.spec.ts`    | OS dark + no cookie → light; dark cookie → dark; system cookie + dark OS → dark; invalid → light.                       |
| E2E    | home/contact surface assertions   | Featured section and contact page backgrounds are light with OS dark, readable headings/body.                           |
| Static | design-system audit               | Zero palette classes in the six files; no `dark:`; allowlist entries removed.                                           |
| Static | catalog check                     | Only if a component/manifest changes.                                                                                   |

## 7. Rollout and rollback

- No flag; the change is visual and applies to all fresh visitors.
- Visitors with an explicit `dark` cookie keep dark; visitors with `system`
  keep the system behavior. Only the no-cookie default changes.
- Rollback is reverting the default line and the token classes; no data or
  schema change.

## 8. Risks

| Risk                                                      | Mitigation                                                                                                |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Explicit dark users see regressions after tokenization    | E2E dark-cookie case + contrast tests; token names are mode-aware.                                        |
| A theme pack overrides tokens differently                 | Run the E2E against the bundled presets or at least the default; token contract tests cover all presets.  |
| The spec update is missed                                 | AC includes the spec/theme docs; the design-system audit checks token usage, not the default text.        |
| Removing allowlist entries exposes unrelated palette debt | Fix only the six named files; do not add new allowlist entries; report any remaining debt as a new issue. |
| Flash/FOUC                                                | Keep server-side cookie resolution; no client-only default switch; no inline script/style.                |
| `system` users are surprised by light                     | The issue documents the decision; a storefront toggle is a separate follow-up.                            |

## 9. Definition of done

- All `THEME-AC-*` criteria in #214 have evidence.
- `npm run audit:design-system -- --error` passes with the six entries removed.
- `npm run test:e2e -- tests/e2e/theme-token-contract.spec.ts` passes.
- `npm run verify` (or the focused commands plus CI) is green.
- The spec says `light` is the default and `system` is explicit.
- The PR uses `Closes #214` and includes before/after screenshots and the
  Playwright output.
