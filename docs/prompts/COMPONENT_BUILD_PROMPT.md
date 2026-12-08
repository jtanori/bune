# Component Build Prompt

~~~text
You are adding or changing a UI component in this repository. Follow the design-system contract
exactly; do not invent a parallel one.

READ FIRST
- docs/specs/DESIGN-SYSTEM_SPEC.md (§2 layer model, §3 tokens, §4 components, §5 surfaces)
- docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md (preflight, placement, and anti-duplication rules)
- docs/specs/COMPONENT-CATALOG.md (the inventory of built and planned entries)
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
  single child when the component can be a link/button.
- Tokens only: bg-surface-card, text-fg-default, border-border-default, rounded-control,
  shadow-elevation-sm, text-sm, etc. No palette classes, no hex, no dark:, no themeable style={{}}.
- Native element first. Add ARIA only to fill gaps. Icon-only buttons require aria-label;
  decorative icons are aria-hidden.
- Focus: visible focus-visible ring using the focus token; never remove focus without a replacement.
- Errors: aria-invalid + aria-describedby, adjacent localized message. Loading: aria-busy and
  activation blocked without losing focus.
- Accessibility: AA contrast from tokens, keyboard operable, >=24px targets, reduced-motion safe.
- Server/client: server by default; add "use client" only for state/effects/handlers/browser APIs.
  Never import @/modules, @/app, @/infrastructure, server-only, env, or the DB into a client atom.
- i18n: atoms receive strings; they do not call useTranslations. Money uses integer minor units and
  the shared formatter.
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
  Coverage is machine-checkable; a component absent from the manifest fails the gate.

VERIFY
  npx tsc --noEmit
  npm run lint
  npm run test -- <the new test>
  npm run verify
Report Verified / Implemented (unverified) / Failed / Blocked with the command output. Do not weaken
tests/types/lint; do not mark Done without evidence.
~~~

## Admin list integration constraint (ISS-203)

Keep authorization, filters, server query windows and pagination footers in routes.
AdminDataTable and AdminStateRegion are presentation-only frozen surfaces. Keep
list loading local; detail authorization/existence must precede streaming for HTTP
404 correctness. Recovery must refresh server data and reset the boundary, not
replay a failed payload. Preserve complete weekly editors and bounded previews.
