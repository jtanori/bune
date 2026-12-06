import { hexToRgbChannels } from "./color-contrast";
import { assertValidThemePreset } from "./token-validation";
import {
  DEFAULT_THEME_ID,
  REQUIRED_THEME_COLOR_TOKENS,
  REQUIRED_THEME_SPACING_TOKENS,
  THEME_FONT_SIZE_STEPS,
  THEME_SPACE_STEPS,
  type ThemeColorTokens,
  type ThemePreset,
} from "./types";

function toKebabCase(value: string): string {
  return value
    .replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
    .replace(/([a-z])([0-9])/g, "$1-$2");
}

function colorDeclarations(colors: ThemeColorTokens): string[] {
  return REQUIRED_THEME_COLOR_TOKENS.flatMap((token) => {
    const name = toKebabCase(token);
    const value = colors[token];
    return [`--${name}: ${value};`, `--${name}-rgb: ${hexToRgbChannels(value)};`];
  });
}

function scalarDeclarations(tokens: object): string[] {
  return Object.entries(tokens)
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([name, value]) => `--${toKebabCase(name)}: ${String(value)};`);
}

function prefixedDeclarations(prefix: string, tokens: object): string[] {
  return Object.entries(tokens)
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([name, value]) => `--${prefix}${toKebabCase(name)}: ${String(value)};`);
}

function typographyDeclarations(preset: ThemePreset): string[] {
  const typography = preset.typography;
  const declarations = [
    `--font-sans: ${typography.fontSans};`,
    `--font-display: ${typography.fontDisplay};`,
    `--font-mono: ${typography.fontMono};`,
    `--heading-tracking: ${typography.headingTracking};`,
    `--heading-weight: ${typography.headingWeight};`,
    `--prose-max-width: ${typography.proseMaxWidth};`,
  ];

  for (const step of THEME_FONT_SIZE_STEPS) {
    declarations.push(
      `--text-${step}: ${typography.fontSize[step]};`,
      `--text-${step}-leading: ${typography.lineHeight[step]};`,
    );
  }

  declarations.push(
    ...prefixedDeclarations("weight-", typography.fontWeight),
    ...prefixedDeclarations("tracking-", typography.tracking),
    ...prefixedDeclarations("leading-", typography.leading),
  );
  return declarations;
}

function spacingDeclarations(preset: ThemePreset): string[] {
  const spacing = preset.spacing;
  return [
    ...THEME_SPACE_STEPS.map((step) => `--space-${step}: ${spacing.primitive[step]};`),
    ...REQUIRED_THEME_SPACING_TOKENS.map((token) =>
      `--space-${toKebabCase(token)}: ${spacing[token]};`,
    ),
  ];
}

function extensionDeclarations(preset: ThemePreset): string[] {
  const declarations: string[] = [];
  const primitive = preset.tokens.primitive ?? {};
  for (const name of Object.keys(primitive).sort()) {
    const value = primitive[name as keyof typeof primitive];
    if (value) declarations.push(`--${name}: ${value};`, `--${name}-rgb: ${hexToRgbChannels(value)};`);
  }

  const component = preset.tokens.component ?? {};
  for (const name of Object.keys(component).sort()) {
    const reference = component[name as keyof typeof component];
    if (!reference) continue;
    const semanticName = /^var\(--([a-z0-9-]+)\)$/.exec(reference)?.[1];
    if (!semanticName) throw new Error(`Invalid component token reference for ${name}`);
    declarations.push(
      `--${name}: ${reference};`,
      `--${name}-rgb: var(--${semanticName}-rgb);`,
    );
  }

  return declarations;
}

function sharedDeclarations(preset: ThemePreset): string[] {
  return [
    ...typographyDeclarations(preset),
    ...spacingDeclarations(preset),
    ...scalarDeclarations(preset.shape),
    ...scalarDeclarations(preset.elevation),
    ...scalarDeclarations(preset.motion),
    ...scalarDeclarations(preset.layoutTokens),
    ...extensionDeclarations(preset),
  ];
}

function geometryDeclarations(geometry: ThemePreset["density"]["comfortable"]): string[] {
  return scalarDeclarations(geometry);
}

function rule(selector: string, declarations: readonly string[]): string {
  return `${selector} {\n${declarations.map((declaration) => `  ${declaration}`).join("\n")}\n}`;
}

function colorModeRule(preset: ThemePreset, mode: "light" | "dark"): string {
  const colors = preset.tokens.semantic.colors[mode];
  const selectors = mode === "light"
    ? `:root[data-theme="${preset.id}"][data-mode="light"],\n:root[data-theme="${preset.id}"][data-mode="system"]`
    : `:root[data-theme="${preset.id}"][data-mode="dark"]`;
  return rule(selectors, [`color-scheme: ${mode};`, ...colorDeclarations(colors)]);
}

/** Render deterministic, cacheable token CSS for the exact bundled preset set. */
export function generateThemeCss(presets: readonly ThemePreset[]): string {
  if (presets.length === 0) throw new Error("At least one theme preset is required");

  const ids = new Set<string>();
  for (const preset of presets) {
    assertValidThemePreset(preset);
    if (ids.has(preset.id)) throw new Error(`Duplicate theme preset id: ${preset.id}`);
    ids.add(preset.id);
  }

  const defaultPreset = presets.find((preset) => preset.id === DEFAULT_THEME_ID);
  if (!defaultPreset) throw new Error(`Generated theme set must contain ${DEFAULT_THEME_ID}`);

  const orderedPresets = [...presets].sort((left, right) =>
    left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
  );
  const blocks = [
    "/* Generated by scripts/generate-theme-css.ts. Do not edit by hand. */",
    rule(":root", [
      "color-scheme: light;",
      ...colorDeclarations(defaultPreset.tokens.semantic.colors.light),
      ...sharedDeclarations(defaultPreset),
      ...geometryDeclarations(defaultPreset.density.comfortable),
    ]),
    ...orderedPresets.flatMap((preset) => [
      rule(`:root[data-theme="${preset.id}"]`, [
        ...sharedDeclarations(preset),
        ...geometryDeclarations(preset.density.comfortable),
      ]),
      rule(
        `:root[data-theme="${preset.id}"][data-density="compact"]`,
        geometryDeclarations(preset.density.compact),
      ),
      colorModeRule(preset, "light"),
      colorModeRule(preset, "dark"),
    ]),
    [
      "@media (prefers-color-scheme: dark) {",
      ...orderedPresets.map((preset) => {
        const block = rule(
          `:root[data-theme="${preset.id}"][data-mode="system"]`,
          [
            "color-scheme: dark;",
            ...colorDeclarations(preset.tokens.semantic.colors.dark),
          ],
        );
        return block.split("\n").map((line) => `  ${line}`).join("\n");
      }),
      "}",
    ].join("\n"),
  ];

  return `${blocks.join("\n\n")}\n`;
}
