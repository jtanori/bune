# Design System Audit Prompt

~~~text
You are re-running the design-system audit. It is a static, reproducible measurement of the
distance between the repository's theming/component claims and its code. It is NOT a visual review
and NOT a behavioural audit.

READ FIRST
- docs/planning/AUDIT-PROCEDURE.md (§0 pin, §1.5 severity, §1.6 stop, §1.7 design-system, §4 format)
- docs/specs/DESIGN-SYSTEM_SPEC.md (the contract being measured)
- docs/planning/DESIGN-SYSTEM-AUDIT.md (prior findings DS-*; this run supersedes by revision)
- The four behavioural audits (GLOBAL/STOREFRONT/DASHBOARD/ACCOUNT) so you do not re-file their work.

PIN
  git rev-parse --short HEAD
  git rev-parse --abbrev-ref HEAD
Record both in the report header. An audit without a revision is a rumour.

INVENTORY
  find src/components -name '*.tsx' | wc -l
  find 'src/app/[locale]' -name 'page.tsx' | wc -l
  find 'src/app/[locale]/admin' -name '*.tsx' | wc -l
  wc -l 'src/app/[locale]/admin/layout.tsx'

MEASURE (paste command + summary + file:line)
1. Token vocabularies: variables defined in tailwind.config.ts, src/app/globals.css, presets.ts,
   and used in TSX. Name any that are undefined or invalid.
2. Adoption: palette-class occurrences and files; var(--…) in TSX; hardcoded shell; theme-aware
   components still hardcoding.
3. Modes: data-theme/data-mode/data-density applied? dark: count? inline <style>? setThemeId consumers?
4. Components: raw button/input/select/textarea/table/dialog; duplicated class strings; page-local
   components; files over 250 lines; missing atoms.
5. Surfaces/slots: declared screen contracts vs implementations vs page-local fallbacks; declared
   slot names vs <StoreSlot> usages; orphan props; regions without contracts.
6. Token gaps: shadows, radii, type sizes, arbitrary values, inline styles, container widths;
   confirm the legacy `ThemePreset.layout` field stays absent, `layoutTokens` is visual-only, and inspect `allowRuntimeThemePreview` only if it is reintroduced.
7. Governance: tests for tokens/contrast/palette; lint rules; manifest; verify wiring.

SEVERITY (AUDIT-PROCEDURE §1.5, unchanged)
C = data loss / wrong money / wrong access / core flow cannot complete.
H = headline promise broken, or shipped UI broken/ inaccessible.
M = correctness/operability gap a user will hit; compounds per new page.
L = drift, docs, config-boundary debt.
If you cannot name the user-visible consequence, it is not C or H.

RULES
- Findings use stable DS-* IDs. The GitHub ISS number is only a tracker handle.
- Cite file:line for every claim. Lexical counts are stated as counts, not rendered-pixel claims.
- Do not re-file behavioural/security/data findings owned by the other four audits; cross-reference.
- Stop at decision-readiness: consequence + fix + effort. Deeper design belongs in the fix spec.
- Out of scope: vendored code, `src/themes` runtime internals (audit the contract), production,
  licence review, pixel diffs.

DELIVERABLE (AUDIT-PROCEDURE §4)
Revision header; executive summary with severity table; definitions; findings (evidence,
consequence, fix, effort); per-surface table; token inventory; roadmap; issue specs; cross-references;
out of scope; evidence index; what is genuinely good; method limits.
Write to docs/planning/DESIGN-SYSTEM-AUDIT.md. Do not mark remediation Done; this is an audit.
~~~
