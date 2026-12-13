# Design System Audit Prompt

```text
SHARED PREAMBLE — read before anything else
1. This repository is Commerce Starter. The working rules are
   docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md; the contract is
   docs/specs/DESIGN-SYSTEM_SPEC.md §2–§5 (normative); the inventory of what already
   exists is docs/specs/COMPONENT-CATALOG.md (generated from src/components/ui/manifest.ts).
2. Tokens only: the 64 required semantic colors of §3.3 (light and dark), plus the type,
   space, shape, elevation, motion, layout, geometry and density families. No palette class,
   no hex, no dark: variant, no themeable style={{}}.
3. Search COMPONENT-CATALOG.md by role and synonym before creating anything. Reuse, extend,
   or state why nothing fits (§4.10). A new component ships with a manifest entry, a test,
   and a regenerated catalog in the same change.
4. Honest status: ISS-204's default-screen and slot work is implemented. All ten keys have
   built-in defaults, route-authored content is available to overrides as children, all 14 slots
   have runtime usages, and tests/integration/surfaces exists. Only LandingScreen and CatalogScreen
   have bundled pack overrides; that is pack coverage, not missing default implementations.
   tests/e2e/theme-token-contract.spec.ts, theme-override.spec.ts and theme-fallback.spec.ts
   cover the token/override/fallback paths, and scripts/audit/design-system.ts exists and runs in
   verify (ISS-207). A full surface × theme × mode × density matrix spec is not present.
5. Never change: unchecked required terms/privacy with policy links outside the labels and
   aria-describedby; checkoutAction / POST /api/v1/checkout as the only order path; MX
   statutory identity and draft/integrity warnings outside replaceable screens; collaborator
   revenue opacity; authz, validation, tests, types, lint, or CSP.
6. Evidence: paste the exact command and its real output. Report Verified / Implemented
   (unverified) / Failed / Blocked. `npm run verify` is the completion gate; if Docker or a
   browser is missing, run every gate that can run and require the branch's CI run — a stage
   you did not run is never a PASS.
7. Bune Lite: `bune-retail` is selected alone by default and pins the preset across localized
   routes, not mode or density. Use `THEME_PACKS=none` for the unpinned fallback. Keep the
   route's live hero and grid from one catalog snapshot, single-currency savings order and
   owned photo fallback. Keep savings off photos. No eligible offer does not mean an empty
   catalog: use neutral copy and an unfiltered link. Check inverse actions when pressed and
   focused, focus after consent Save, separate policy links and stacked phone signup/footer.
   No banner or carousel editor in Lite. See PAGES_SPEC §3.1.
   Keep local Montserrat URLs content-hashed by the build. Check rendered letters, digits and
   Spanish accents in both locales; loading a font file alone does not verify coverage.

You are re-running the design-system audit. It is a static, reproducible measurement of the
distance between the repository's theming/component claims and its code. It is NOT a visual review
and NOT a behavioural audit.

READ FIRST
- docs/planning/AUDIT-PROCEDURE.md (§0 pin, §1.5 severity, §1.6 stop, §1.7 design-system, §4 format)
- docs/specs/DESIGN-SYSTEM_SPEC.md (the contract being measured)
- docs/planning/DESIGN-SYSTEM-AUDIT.md (prior findings DS-*; this run supersedes by revision)
- The four behavioural audit documents (GLOBAL / STOREFRONT / DASHBOARD / ACCOUNT) plus this one, the
  fifth, so you do not re-file their work: docs/planning/{GLOBAL,STOREFRONT,DASHBOARD,ACCOUNT}-AUDIT.md

PIN
  git rev-parse --short HEAD
  git rev-parse --abbrev-ref HEAD
Record both in the report header. An audit without a revision is a rumour.

INVENTORY (these are the numbers that exist today; re-measure, do not copy them)
  find src/app/'[locale]' -name 'page.tsx' | wc -l        # 44
  find src/app/'[locale]'/admin -name '*.tsx' | wc -l     # 35
  find src/components/ui -name '*.tsx' | wc -l            # 22 atoms
  wc -l src/app/'[locale]'/admin/layout.tsx               # 153 lines in a shell, not 148
There is no src/app/[locale]/admin/layout.tsx "hardcoded shell" any more: it is AdminShell.

MEASURE (paste command + summary + file:line)
1. Token vocabularies: variables defined in tailwind.config.ts, src/app/globals.css (the temporary
   legacy aliases), presets.ts, and used in TSX. Name any that are undefined or invalid.
2. Adoption: palette-class occurrences and files (a comment-stripped census, not a raw grep —
   prose names forbidden classes legitimately); var(--…) in TSX; hardcoded shell; theme-aware
   components still hardcoding. Lite's static audit has no palette or dark: findings. Recheck the
   removed exceptions and any semantic custom properties in decorative SVGs.
3. Modes: data-theme/data-mode/data-density applied? dark: count? inline <style>? setThemeId consumers?
   Note that ThemeSwitcher does not exist yet, so setThemeId has no consumer.
4. Components: raw button/input/select/textarea/table/dialog; duplicated class strings; page-local
   components; files over 250 lines; missing atoms. Re-measure the tree: ISS-204 extracted the catalog
   and PDP route data loaders so every localized page is now within the 250-line budget.
5. Surfaces/slots: declared screen contracts vs implementations vs fallbacks — count them honestly:
   10 keys, 10 built-in default templates, 2 bundled pack overrides. Declared slot names vs
   <StoreSlot> usages; orphan props; regions without contracts; note that PortalSlotName is still
   a future type and that AuthTemplate/AccountSurface are not screen contracts.
6. Token gaps: shadows, radii, type sizes, arbitrary values, inline styles, container widths;
   confirm the legacy `ThemePreset.layout` field stays absent, `layoutTokens` is visual-only, and
   inspect `allowRuntimeThemePreview` only if it is reintroduced (it is currently gone).
7. Governance: tests for tokens/contrast/palette; lint rules; manifest; verify wiring. State plainly
   that catalog:check is wired into scripts/verify.sh and ci.yml, theme:check is local-only, and
   tests/integration/surfaces/* plus tests/unit/component-catalog.test.ts exist. The design-system
   audit script (`scripts/audit/design-system.ts`) exists and runs in verify (ISS-207); theme e2e
   coverage is `theme-token-contract.spec.ts`, `theme-override.spec.ts`, `theme-fallback.spec.ts`.
   A full surface × theme × mode × density matrix spec does not exist.

SEVERITY (AUDIT-PROCEDURE §1.5, unchanged)
C = data loss / wrong money / wrong access / core flow cannot complete.
H = headline promise broken, or shipped UI broken/ inaccessible.
M = correctness/operability gap a user will hit; compounds per new page.
L = drift, docs, config-boundary debt.
If you cannot name the user-visible consequence, it is not C or H.

RULES
- Findings use stable DS-* IDs. The GitHub ISS number is only a tracker handle.
- Cite file:line for every claim. Lexical counts are stated as counts, not rendered-pixel claims.
- Do not re-file behavioural/security/data findings owned by the other four audit documents
  (`GLOBAL`, `STOREFRONT`, `DASHBOARD`, `ACCOUNT`); cross-reference them by ID (§5 of the procedure).
- Do not claim WCAG conformance for the shipped UI: 33 token contrast pairs are tested per preset
  and mode, but no screen-level accessibility audit exists.
- Stop at decision-readiness: consequence + fix + effort. Deeper design belongs in the fix spec.
- Out of scope: vendored code, src/themes runtime internals (audit the contract), production,
  licence review, pixel diffs.

DELIVERABLE (AUDIT-PROCEDURE §4)
Revision header; executive summary with severity table; definitions; findings (evidence,
consequence, fix, effort); per-surface table; token inventory; roadmap; issue specs; cross-references;
out of scope; evidence index; what is genuinely good; method limits.
Write to docs/planning/DESIGN-SYSTEM-AUDIT.md under a NEW dated addendum. Number it with the next
**unused** section number — read the file's headings first; do not assume a number and do not renumber
history. (The 2026-12-07 Stream C addendum was renumbered from a duplicate §14 to §15 on 2026-12-08, and
§16 was added the same day, which is exactly why the number must be read rather than guessed.) Cite
headings, not line numbers.
Do not mark remediation Done; this is an audit.
```

## Admin feature components

Admin-only components such as `CatalogImportWizard` (ISS-213) follow the same
manifest, semantic-token, and catalog rules. Reuse the registered component
instead of creating a second import flow. Its native file input is a dated
audit allowlist exception until a generic file-dropzone atom exists.
