# Component Build Prompt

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

You are adding or changing a UI component in this repository. Follow the design-system contract
exactly; do not invent a parallel one.

READ FIRST
- docs/specs/DESIGN-SYSTEM_SPEC.md (§2 layer model, §3 tokens, §4 components, §5 surfaces)
- docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md (preflight, placement, and anti-duplication rules)
- docs/specs/COMPONENT-CATALOG.md and src/components/ui/manifest.ts (the inventory of record and its machine-readable source)
- docs/planning/DESIGN-SYSTEM-AUDIT.md (the DS-* findings; do not reintroduce them)
- The nearest existing atom/molecule/organism and its test
- For admin session revocation, reuse RevokeSessionsForm; confirmation is not authorization,
  and the server action must retain its capability check and audit.

CLASSIFY BEFORE YOU CODE
Preflight (no duplicates):
0. Read docs/specs/COMPONENT-CATALOG.md. Search by role and by synonym. Name the closest
   existing component and say whether you are reusing it, extending it (variant/size/tone/slot),
   or creating something genuinely new. If a component covers ~80% of the role, extend it.
   A second component for the same role+layer is a defect, not a style choice.

Answer in one line each:
1. Token, atom, molecule, organism, surface, or route? Use the decision tests in §2.1.
2. Does it fetch, authorize, mutate, or redirect? If yes it is a route/service, not a component.
3. Is this its second real use? If no, keep it page-local until it is.
4. What is its typed prop contract (variant/size/tone, state booleans, asChild)?
5. Which tokens does it consume? If a value is not a token, stop and add the token first.
6. What is its manifest entry: purpose, whenToUse, whenNotToUse, ownerSurface, tokens, a11y?

IMPLEMENT
- Location: shared atoms live in src/components/ui; molecules, organisms, and surfaces go in the
  existing domain or surface folder that owns the role. Do not create new patterns/ or blocks/
  directories just to mirror a layer name.
- File kebab-case; export PascalCase; one component per file (private subcomponents allowed).
- Props: variant is mutually exclusive; size is sm|md|lg (+icon where relevant); tone is
  neutral|brand|success|warning|danger|info; state via boolean props mapped to ARIA/data attrs.
- Merge className last with cn() (clsx + tailwind-merge). Forward ...rest. Support asChild for a
  single child when the component can be a link/button (copy clone-slot.ts, do not re-invent it).
- Variant utilities use the names tailwind.config.ts actually generates: border-border-subtle,
  bg-surface-card, text-status-error-fg, ring-focus, ring-offset-focus-offset. A class such as
  `border-border-default` for a *colour* is valid; `bg-status-success` (solid) only pairs with
  `text-fg-on-status`.
- Tokens only: bg-surface-card, text-fg-default, border-border-default, rounded-control,
  shadow-xs, text-sm, etc. No palette classes, no hex, no dark:, no themeable style={{}}.
- Native element first. Add ARIA only to fill gaps. Icon-only buttons require aria-label;
  decorative icons are aria-hidden.
- Focus: visible focus-visible ring using the focus token (see control-styles.ts); never remove
  focus without a replacement.
- Data hooks: data-slot + data-variant/data-size/data-state (and data-tone where tone exists) are
  always present for styling/testing.
- Errors: aria-invalid + aria-describedby, adjacent localized message. Loading: aria-busy and
  activation blocked without losing focus (`loading` must not set the native `disabled` attribute —
  Button and IconButton keep focus by blocking activation instead).
- Accessibility: AA contrast from tokens, keyboard operable, >=24px targets, reduced-motion safe.
- Server/client: server by default; add "use client" only for state/effects/handlers/browser APIs.
  Never import @/modules, @/app, @/infrastructure, server-only, env, or the DB into a client atom.
- i18n: atoms receive strings; they do not call useTranslations. Money uses integer minor units and
  the shared formatter (src/lib/money.ts).
- Size: split a component over 250 lines; extract a surface/organism from a page over 250 lines.

STATES (every data-bearing component)
- Decide which of the ten states apply — inbox zero, no results, empty cart, no tasks, offline,
  first run, no messages, no files, no alerts, drop zone — and name them in the PR. Only the ones
  that genuinely apply; do not invent surfaces to satisfy the list.
- Never collapse two variants into one string: "you have no records yet" and "nothing matches these
  filters" are different states with different escapes (create vs. clear filters).
- Reuse `EmptyState` (and `CartEmptyState` where the empty region is a cart) instead of a muted
  `<p>` or a zero-row table. Keep the region heading. At most two actions (`action`,
  `secondaryAction`). Never `role="alert"` for an empty region, and never a dead end without a way
  out. See DESIGN-SYSTEM_SPEC §5.4.1.
- A live region must exist before its message changes: mount one `role="status"` container and
  toggle its text rather than mounting it on the transition (ARIA22).

TEST (co-located or tests/unit/components)
- Renders; every variant/size/tone; disabled/loading; className merge; ref/rest forwarding;
  data-slot/data-state; ARIA associations; keyboard path for interactive components.
- Add a manifest entry (name, layer, file, purpose, whenToUse, whenNotToUse, status, ownerSurface,
  tokens, a11y, since) and regenerate `docs/specs/COMPONENT-CATALOG.md` with `npm run catalog:build`.
  tests/unit/components/atom-contract.test.ts fails when a src/components/ui/*.tsx file has no
  manifest entry, when an entry names a missing file, or when a "planned" entry's file already exists.

VERIFY
  npx tsc --noEmit
  npm run lint
  npm run test -- <the new test>
  npm run catalog:check
  npm run verify                  # the full gate; AGENTS.md requires it before reporting complete
Report Verified / Implemented (unverified) / Failed / Blocked with the command output. When
`npm run verify` cannot run (no Docker, no browser), "SKIPPED" alone is not evidence: run every gate
that can run individually (`npm run build`, `npm run test:unit`, `theme:check`, `npm run evidence:check`)
and paste each result, then require the branch's GitHub Actions run — the `Full System Verification`
job runs integration, Playwright, and the themed E2E gate. Until that run is linked the honest status
is `Implemented (unverified)`. Do not weaken tests/types/lint; do not mark Done without evidence.
```

## Admin list integration constraint (ISS-203)

Keep authorization, filters, server query windows and pagination footers in routes.
AdminDataTable and AdminStateRegion are presentation-only frozen surfaces. Keep
list loading local; detail authorization/existence must precede streaming for HTTP
404 correctness. Recovery must refresh server data and reset the boundary, not
replay a failed payload. Preserve complete weekly editors and bounded previews.

## Admin feature components

Admin-only components such as `CatalogImportWizard` (ISS-213) follow the same
manifest, semantic-token, and catalog rules. Reuse the registered component
instead of creating a second import flow. Its native file input is a dated
audit allowlist exception until a generic file-dropzone atom exists.
