# [Theme name] — Visual Specification

> **How to use:** copy this file to `docs/planning/<THEME-ID>-VISUAL-SPEC.md` and replace every `[fill in]` / `TBD`. Delete guidance only after the section is either completed or explicitly marked `Not applicable` with a reason. This is a design handoff, not the ThemePack source file.
>
> **Authority:** `docs/specs/DESIGN-SYSTEM_SPEC.md` §3–§6 and `docs/specs/THEMING_SPEC.md`. The repository's token contract, validators, and component catalog are authoritative. Do not invent a second token vocabulary.
>
> **Stack-first rule:** the current stack wins. References inform approved design/branding only; they are not technical, schema, API, workflow, security, policy, or legal blueprints. Preserve stack-owned behavior, authorization, data boundaries and governed legal/compliance content. Any apparently needed new capability is a candidate for evaluation, not an inferred or committed requirement. The upstream project decides whether/how reusable functionality is provided; downstream-only implementations carry downstream maintenance and compatibility risk.

## 1. Theme brief

| Field | Value |
|---|---|
| Theme ID (kebab-case) | `[fill in]` |
| Display name | `[fill in]` |
| Version / review date | `[fill in]` |
| Design owner / approver | `[fill in]` |
| Source types | `[HTML capture / Figma / screenshots / source site / design file / other]` |
| Source locations and manifest | `[paths or approved links; do not put credentials in URLs]` |
| Target application surfaces | `[landing, catalog, PDP, booking, auth, legal, etc.]` |
| Explicitly out-of-scope surfaces | `[fill in]` |
| Visual-fidelity status | `Not assessed / Evidence extracted / Implemented, comparison pending / Approved` |

### Design intent

- **One-sentence direction:** `[fill in]`
- **Three defining visual traits:** `[fill in]`
- **Brand-neutral rules:** `[what is reusable visual language vs tenant-specific logo/name/copy/pricing]`
- **Known fidelity limits:** `[missing states, unavailable assets/fonts, conflicting references, etc.]`

## 2. Evidence and reference capture index

List source captures and observed states. Use one row per page/state/viewport. Mark observed facts separately from assumptions.

| Ref ID | Source file/page | Page family | State captured | Viewport / scale | Rendered successfully? | Evidence file or artifact | Confidence / notes |
|---|---|---|---|---|---|---|---|
| R-01 | `[fill in]` | `[fill in]` | `[default, empty, etc.]` | `[fill in]` | `[yes/no/partial]` | `[fill in]` | `[observed / inferred / unavailable]` |

**Recommended viewports when source allows rendering:** desktop `1440×900`, tablet `768×1024`, mobile `390×844`. Record browser engine/version, device scale, locale, color scheme, reduced-motion setting, and whether fonts loaded. If the source cannot render at a viewport, say so; do not imply mobile fidelity from desktop-only evidence.

### Page-family inventory

Inventory **every supplied capture** as an approved visual reference and include it in the visual coverage matrix. Group sibling files into design families and map each family to the closest existing stack surface. A capture filename is not a route request; do not create one application route per reference file. Record unsupported surfaces/regions and accepted visual deviations explicitly rather than omitting references or inventing functionality.

| Page family | Captures included | Shared shell/regions | First-release target? | Reuse / new layout notes |
|---|---|---|---|---|
| `[fill in]` | `[fill in]` | `[fill in]` | `[yes/no]` | `[fill in]` |

## 3. Extraction method and evidence quality

- **How references were rendered/inspected:** `[browser, tool, local server or source app]`
- **How computed styles were collected:** `[computed-style inspection / source CSS / design-system variables / measurements]`
- **How images/logos/fonts were inventoried:** `[method]`
- **Reference limitations:** `[missing chunks, data-URI assets, no mobile capture, font fallback, inaccessible interactions, etc.]`

Evidence labels used below:

- `Observed`: directly measured/visible in an available capture.
- `Inferred`: likely design intent but not directly proven by available evidence.
- `Decision`: approved choice made for this implementation.
- `Unknown`: needs evidence or owner decision.

## 4. Design-token mapping

For color mappings, enumerate **every** required name in `REQUIRED_THEME_COLOR_TOKENS` from `src/themes/types.ts`; keep the code/spec as the exhaustive list. Every semantic color needs approved light and dark values. Do not mechanically invert light colors. Record the contrast results required by the design-system spec and tests.

| Token family / role | Source evidence and value | Current token name | Proposed value(s) | Evidence label | Contrast / validation | Gap or decision |
|---|---|---|---|---|---|---|
| Surface page / card / elevated / muted / inverse / nav | `[fill in]` | `[existing semantic name]` | `[light + dark]` | `[Observed/etc.]` | `[ratio/check]` | `[fill in]` |
| Foreground / link / disabled / on-brand | `[fill in]` | `[existing semantic name]` | `[light + dark]` | `[Observed/etc.]` | `[ratio/check]` | `[fill in]` |
| Primary / hover / active / accent | `[fill in]` | `[existing semantic name]` | `[light + dark]` | `[Observed/etc.]` | `[ratio/check]` | `[fill in]` |
| Status: success / warning / error / info | `[fill in]` | `[existing semantic names]` | `[light + dark]` | `[Observed/etc.]` | `[33-pair test]` | `[fill in]` |
| Border / focus / selection / overlay | `[fill in]` | `[existing semantic names]` | `[light + dark]` | `[Observed/etc.]` | `[ratio/check]` | `[fill in]` |
| Skeleton / chart | `[fill in]` | `[existing semantic names]` | `[light + dark]` | `[Observed/etc.]` | `[check]` | `[fill in]` |
| Typography families and scale | `[computed family/size/weight/leading/tracking]` | `fontSans`, `fontDisplay`, etc. | `[proposed]` | `[Observed/etc.]` | `[font availability]` | `[unsupported weight/size?]` |
| Spacing and rhythm | `[measured gutters/section/card/field gaps]` | `ThemeSpacingTokens` names | `[proposed values]` | `[Observed/etc.]` | `[density check]` | `[fill in]` |
| Shape and borders | `[radii/widths]` | `ThemeShapeTokens` names | `[proposed values]` | `[Observed/etc.]` | `[check]` | `[fill in]` |
| Elevation | `[shadow definitions/observations]` | `ThemeElevationTokens` names | `[proposed values]` | `[Observed/etc.]` | `[check]` | `[fill in]` |
| Motion | `[durations/easings/reduced-motion]` | `ThemeMotionTokens` names | `[proposed values]` | `[Observed/etc.]` | `[reduced-motion check]` | `[fill in]` |
| Layout / density / z-index | `[containers/gutters/header/controls/overlay layers]` | `ThemeLayoutTokens` + geometry names | `[proposed values]` | `[Observed/etc.]` | `[comfortable + compact]` | `[fill in]` |

### Token contract decision

- **All existing tokens can express the reference?** `[yes/no/unknown]`
- **Unsupported values discovered:** `[e.g. weight 300, size beyond 6xl, new geometry]`
- **Proposed handling:** `[use existing token / extend shared contract / accept a documented visual deviation]`
- **Files/spec/tests that change if the token contract expands:** `[types, presets, generator, Tailwind mapping, validation, contrast tests, generated CSS, docs]`
- **Approval:** `[owner/date]`

Do not add token fields that the generator/Tailwind mapping does not consume. Geometry belongs in the prescribed spacing/shape/layout/density families, not color aliases.

## 5. Layout and responsive specification

| Region | Desktop measurements and behavior | Tablet behavior | Mobile measurements and behavior | Source refs | Implementation owner (route/screen/slot/component) |
|---|---|---|---|---|---|
| Shared header/navigation | `[height, alignment, sticky, links, actions]` | `[fill in]` | `[menu behavior, order, spacing]` | `[R-IDs]` | `[fill in]` |
| Hero | `[content width, image/text split, alignment]` | `[fill in]` | `[stack/crop/CTA order]` | `[R-IDs]` | `[fill in]` |
| Product grid/cards | `[columns, card ratio, gap]` | `[fill in]` | `[fill in]` | `[R-IDs]` | `[fill in]` |
| PDP | `[gallery/buy-box proportions]` | `[fill in]` | `[stack/order/sticky behavior]` | `[R-IDs]` | `[fill in]` |
| Footer | `[columns, max width]` | `[fill in]` | `[stack/order]` | `[R-IDs]` | `[fill in]` |
| Other | `[fill in]` | `[fill in]` | `[fill in]` | `[R-IDs]` | `[fill in]` |

- **Content max widths and horizontal gutters:** `[fill in]`
- **Breakpoints evidenced by source:** `[fill in; distinguish source breakpoints from app breakpoints]`
- **Image ratios, focal points, crop rules:** `[fill in]`
- **Responsive behavior not visible in source:** `[fill in]`

## 6. Component and interaction recipes

Map to existing components/slots before proposing new ones. Cite the component catalog entry and state whether to reuse, extend, or create.

| UI element/region | Existing component/slot | Reuse / extend / new | Visual recipe (token roles, dimensions) | States observed | States not captured / implementation behavior | A11y notes |
|---|---|---|---|---|---|---|
| `[fill in]` | `[fill in]` | `[fill in]` | `[fill in]` | `[fill in]` | `[fill in]` | `[fill in]` |

State matrix for interactive pieces:

| Component | Default | Hover | Focus-visible | Selected/expanded | Disabled | Loading | Error/empty | Reduced motion | Reference evidence or explicit app decision |
|---|---|---|---|---|---|---|---|---|---|
| `[fill in]` | `[fill in]` | `[fill in]` | `[fill in]` | `[fill in]` | `[fill in]` | `[fill in]` | `[fill in]` | `[fill in]` | `[fill in]` |

Reference states absent from the captures must be marked `Not comparable`; use the application's accessibility and behavior contracts rather than inventing reference behavior.

## 7. Asset and font register

| Asset ID | Source/reference occurrence | Role | Dimensions / ratio | Approved final file | Format / optimized size | Alt text / decorative? | License/rights/source | Status |
|---|---|---|---|---|---|---|---|---|
| `[fill in]` | `[fill in]` | `[logo / hero / card / icon / font]` | `[fill in]` | `[path or approved substitute]` | `[fill in]` | `[fill in]` | `[fill in]` | `[observed / needs approval / approved / omitted]` |

- **Fonts actually supplied:** `[family, weight/style, file, license; or “family names only; no font binaries supplied”]`
- **Fallback decision:** `[approved local/system stack]`
- **CSP implications:** `[self-hosted assets and any required policy adjustment; no remote origins without review]`
- **Source assets retained outside Git or committed:** `[location and reason]`

## 8. Current-stack fit and implementation plan

The theme pack should recreate as much of the approved visual composition as current stack contracts allow. Map all reference families to existing stack surfaces first; use supported slot/screen composition for distinctive layouts where appropriate. A capture filename is not a route request. Keep feature requests separate from theme work: visual mismatch is not by itself a route, data-model, workflow, security or policy requirement. Record unsupported regions as explicit gaps/deviations rather than omitting references or inventing functionality.

| Approved visual requirement | Supported as-is? | Existing token/component/route | Extension required | New presentation work / owner |
|---|---|---|---|---|
| `[visual or surface requirement]` | `[yes/partial/no]` | `[file/contract]` | `[fill in]` | `[fill in]` |

### New capability candidates (evaluate separately; not inferred requirements)

| Candidate capability | Current-stack finding | Upstream feature proposal to evaluate? | Downstream-only option and owner/risk | Approved scope/status |
|---|---|---|---|---|
| `[candidate or none]` | `[existing capability/gap and evidence]` | `[yes/no/undecided; decision owner]` | `[none or downstream owner + maintenance/compatibility risk]` | `[not approved / approved / rejected]` |

Legal pages, required disclosures, privacy/retention behavior and regulatory wording remain governed by the stack and approved content; do not derive or import them from visual references.

### Proposed theme pack

- **Pack ID / preset ID:** `[fill in]`
- **Slots to override:** `[fill in; cite typed contracts]`
- **CommerceScreensPack overrides, if any:** `[fill in; only if a slot cannot express the composition]`
- **Existing components to reuse:** `[fill in]`
- **New components/tokens proposed:** `[none unless justified by component catalog/spec]`
- **Routes/data/behavior intentionally unchanged:** `[fill in]`

## 9. Visual comparison and fidelity sign-off

Capture reference and implementation at the same browser, locale, viewport, scale and reduced-motion settings from §2. Store a compact, approved screenshot package at `[approved persistent path]`; do not rely on temporary upload paths. Compare side-by-side and with an overlay/difference image, then review manually. Pixel-diff scores are diagnostic only when dynamic content, unavailable fonts, or nondeterministic images differ.

| Ref ID | Implementation route | Viewport | Main mismatch | Resolution (token/component/asset) | Remaining deviation | Reviewer / decision |
|---|---|---|---|---|---|---|
| `[R-01]` | `[fill in]` | `[fill in]` | `[fill in]` | `[fill in]` | `[none / accepted deviation]` | `[fill in]` |

### Sign-off checklist

- [ ] Page families and target states are grouped; launch scope is explicit.
- [ ] Computed values and layout measurements are recorded with evidence labels.
- [ ] Every required semantic color token has an approved light/dark value and contrast results.
- [ ] Typography, font files/licenses/fallbacks and unsupported scale/weight gaps are resolved.
- [ ] Responsive behavior is measured at target viewports; unobserved behavior is labeled as a decision.
- [ ] Asset crops, alt text, rights and optimized output are approved.
- [ ] Existing component/slot reuse and any justified extensions are documented.
- [ ] Reference vs implementation screenshot matrix has been reviewed; all remaining visual deviations are accepted.
- [ ] Accessibility, responsive, design-system, theme and E2E checks pass.

**Final status:** `Evidence extracted / Implemented, comparison pending / Approved with deviations / Approved`
**Design approver and date:** `[fill in]`
