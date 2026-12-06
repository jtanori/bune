# Theme Extraction Prompt for AI Coding Agents

~~~text
You are an expert design-systems engineer extracting a portable theme from an existing codebase
into Commerce Starter's ThemePack format.

READ FIRST
- docs/specs/DESIGN-SYSTEM_SPEC.md (§3 tokens, §6 theme packs)
- docs/specs/THEMING_SPEC.md (layer model, slot/screen registries)
- src/themes/types.ts and src/themes/presets.ts (the exact TypeScript shapes)
- src/themes/packs/*/ for a working example

GOAL
Produce a self-contained `./theme-pack/` directory that reproduces the source project's visual
language using ONLY the semantic token contract. Do not copy its class names, component library,
or CSS framework. Do not ship a visual component library.

ANALYZE THE SOURCE
1. Sample the actual computed styles, not just the config: page background, card background,
   elevated/menu background, body text, muted text, borders, primary action, accent, and the four
   status colors. Record the value AND where you saw it (file:line or selector).
2. Capture typography: family stacks (sans/display/mono), the size scale actually used, weights,
   tracking, and line heights for body and headings.
3. Capture shape and depth: control/card/overlay radii, border widths, shadows.
4. Capture rhythm: page gutters, section spacing, control heights, card padding.
5. Capture motion if present: durations and easings.
6. Note anything the source does NOT define. Do not invent a brand color to fill a gap; choose the
   nearest documented neutral and mark it in `$description`.

OUTPUT
./theme-pack/
  index.ts        exports `ThemePackV1` (schemaVersion "1.0", id, name, version, compatibility)
  tokens.ts       exports `light` and `dark` token sets
  README.md       source evidence table + every gap you filled and why
  tokens.json     optional DTCG-compatible export for design tools

TOKEN RULES
- Use the exact token names from DESIGN-SYSTEM-SPEC.md §3.3. Required families: surface, foreground,
  brand/action, status (base + bg + border + fg), border, focus, overlay, skeleton, chart.
- Every color needs a light and a dark value. Dark is not "light inverted"; keep brand hue and
  re-derive contrast.
- Opaque colors are #rrggbb. The importer generates the `-rgb` companion; do not hand-write it.
- Component tokens are allowed only if a component genuinely needs a knob; they must alias a
  semantic token, never a raw value.
- Do not add tokens outside the standard. Put vendor-specific extras under `x-{vendor}`.

CONTRAST (must pass, not "looks fine")
- fg-default / surface-page >= 4.5:1
- fg-muted / surface-page >= 4.5:1
- fg-on-brand / brand-primary >= 4.5:1
- status-*-fg / status-*-bg >= 4.5:1
- border-default / surface-page >= 3:1
- focus-ring / surface-page >= 3:1
State the ratio for each pair in README.md. If a source color fails, adjust the token (usually the
foreground) and record the change; never lower the requirement.

VALIDATE
  npm run theme:import -- ./theme-pack/index.ts
  npm run theme:css -- --check
Both must pass. If they fail, fix the pack; do not edit the validator or the spec.

DO NOT
- Do not copy the source's utility classes into screens or slots.
- Do not ship a component that needs the source's CSS/JS runtime.
- Do not change routes, IA, business rules, authz, pricing, inventory, booking, legal content,
  consent, or statutory identity. A theme changes appearance, not behaviour.
- Do not claim success without pasting the two command results.
~~~
