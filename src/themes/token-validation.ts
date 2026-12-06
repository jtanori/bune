import { contrastRatio } from "./color-contrast";
import {
  REQUIRED_THEME_COLOR_TOKENS,
  REQUIRED_THEME_ELEVATION_TOKENS,
  REQUIRED_THEME_GEOMETRY_TOKENS,
  REQUIRED_THEME_LAYOUT_LENGTH_TOKENS,
  REQUIRED_THEME_SPACING_TOKENS,
  REQUIRED_THEME_Z_INDEX_TOKENS,
  THEME_DENSITIES,
  THEME_FONT_SIZE_STEPS,
  THEME_FONT_WEIGHT_NAMES,
  THEME_LEADING_NAMES,
  THEME_SPACE_STEPS,
  THEME_TRACKING_NAMES,
  type ThemeColorTokens,
  type ThemePreset,
} from "./types";

export interface ThemeContrastPair {
  foreground: keyof ThemeColorTokens;
  background: keyof ThemeColorTokens;
  minimum: number;
  role: string;
}

const statusNames = ["Success", "Warning", "Error", "Info"] as const;
const DURATION_TOKEN_NAMES = ["durationInstant", "durationFast", "durationBase", "durationSlow"] as const;
const EASING_TOKEN_NAMES = ["easeStandard", "easeEmphasized", "easeExit"] as const;
const RADIUS_TOKEN_NAMES = [
  "radiusNone", "radiusXs", "radiusSm", "radiusMd", "radiusLg", "radiusXl", "radius2xl", "radiusFull",
  "radiusControl", "radiusCard", "radiusOverlay", "radiusPill",
] as const;
const BORDER_WIDTH_TOKEN_NAMES = ["borderWidth0", "borderWidth1", "borderWidth2", "borderWidthControl", "ringWidth", "ringOffset"] as const;

export const REQUIRED_THEME_CONTRAST_PAIRS: readonly ThemeContrastPair[] = [
  { foreground: "fgDefault", background: "surfacePage", minimum: 4.5, role: "default text on page" },
  { foreground: "fgMuted", background: "surfacePage", minimum: 4.5, role: "muted text on page" },
  { foreground: "fgDefault", background: "surfaceCard", minimum: 4.5, role: "default text on card" },
  { foreground: "fgMuted", background: "surfaceCard", minimum: 4.5, role: "muted text on card" },
  { foreground: "fgOnBrand", background: "brandPrimary", minimum: 4.5, role: "text on brand" },
  { foreground: "brandPrimaryFg", background: "brandPrimary", minimum: 4.5, role: "brand action label" },
  { foreground: "brandAccentFg", background: "brandAccent", minimum: 4.5, role: "accent label" },
  { foreground: "actionSecondaryFg", background: "actionSecondary", minimum: 4.5, role: "secondary action label" },
  { foreground: "fgInverse", background: "surfaceInverse", minimum: 4.5, role: "inverse text" },
  { foreground: "fgLink", background: "surfacePage", minimum: 4.5, role: "link on page" },
  { foreground: "fgLinkHover", background: "surfacePage", minimum: 4.5, role: "hovered link on page" },
  { foreground: "selectionFg", background: "selectionBg", minimum: 4.5, role: "selected text" },
  { foreground: "borderDefault", background: "surfacePage", minimum: 3, role: "default control boundary" },
  { foreground: "borderInteractive", background: "surfacePage", minimum: 3, role: "interactive boundary" },
  { foreground: "focusRing", background: "surfacePage", minimum: 3, role: "focus ring on page" },
  { foreground: "focusRing", background: "focusRingOffset", minimum: 3, role: "focus ring on offset" },
  { foreground: "borderInverse", background: "surfaceInverse", minimum: 3, role: "inverse boundary" },
  ...statusNames.flatMap((name) => {
    const lower = name.toLowerCase();
    return [
      {
        foreground: `status${name}` as keyof ThemeColorTokens,
        background: "surfacePage" as keyof ThemeColorTokens,
        minimum: 3,
        role: `${lower} status indicator on page`,
      },
      {
        foreground: `status${name}Fg` as keyof ThemeColorTokens,
        background: `status${name}Bg` as keyof ThemeColorTokens,
        minimum: 4.5,
        role: `${lower} text on status background`,
      },
      {
        foreground: `status${name}Border` as keyof ThemeColorTokens,
        background: `status${name}Bg` as keyof ThemeColorTokens,
        minimum: 3,
        role: `${lower} status boundary`,
      },
      {
        foreground: "fgOnStatus" as keyof ThemeColorTokens,
        background: `status${name}` as keyof ThemeColorTokens,
        minimum: 4.5,
        role: `${lower} solid status label`,
      },
    ];
  }),
];

const HEX_COLOR = /^#[\da-f]{6}$/i;
const PRIMITIVE_NAME = /^ref-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const COMPONENT_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;
const TOKEN_REFERENCE = /^var\(--([a-z0-9]+(?:-[a-z0-9]+)*)\)$/;
const THEME_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FONT_STACK = /^[A-Za-z0-9_,\s.'"-]+$/;
const CSS_LENGTH = /^(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|ch|vw|vh|%)$/;
const SHADOW_LENGTH = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|%)?$/;
const TRACKING = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:em|px|rem)$/;
const LINE_HEIGHT = /^(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|%)?$/;
const FONT_WEIGHT = /^(?:[1-9]00|normal|bold)$/;
const DURATION = /^\d+(?:\.\d+)?(?:ms|s)$/;
const TIMING_FUNCTION = /^(?:linear|ease(?:-in|-out|-in-out)?|cubic-bezier\(\s*-?\d*\.?\d+\s*,\s*-?\d*\.?\d+\s*,\s*-?\d*\.?\d+\s*,\s*-?\d*\.?\d+\s*\))$/;
const SHADOW_COLOR = /^(?:#[\da-f]{6}(?:[\da-f]{2})?|rgba?\(\s*\d+(?:\.\d+)?\s*,\s*\d+(?:\.\d+)?\s*,\s*\d+(?:\.\d+)?(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toKebabCase(value: string): string {
  return value
    .replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
    .replace(/([a-z])([0-9])/g, "$1-$2");
}

function splitShadowLayers(value: string): string[] | undefined {
  const layers: string[] = [];
  let depth = 0;
  let start = 0;

  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (character === "(") depth += 1;
    if (character === ")") {
      depth -= 1;
      if (depth < 0) return undefined;
    }
    if (character === "," && depth === 0) {
      layers.push(value.slice(start, index).trim());
      start = index + 1;
    }
  }

  if (depth !== 0) return undefined;
  layers.push(value.slice(start).trim());
  return layers.every(Boolean) ? layers : undefined;
}

function isSafeBoxShadow(value: string): boolean {
  if (value === "none") return true;
  const layers = splitShadowLayers(value);
  if (!layers || layers.length > 4) return false;

  return layers.every((layer) => {
    const colorMatch = /(#[\da-f]{6}(?:[\da-f]{2})?|rgba?\([^)]*\))$/i.exec(layer);
    if (!colorMatch || !SHADOW_COLOR.test(colorMatch[1]!)) return false;

    const lengths = layer.slice(0, colorMatch.index).trim().replace(/^inset\s+/, "").split(/\s+/);
    return lengths.length >= 2 && lengths.length <= 4 && lengths.every((length) => SHADOW_LENGTH.test(length));
  });
}

function validateStringTokens(
  record: unknown,
  tokenNames: readonly string[],
  label: string,
  predicate: (value: string) => boolean,
  valueDescription: string,
  errors: string[],
): void {
  if (!isRecord(record)) {
    errors.push(`${label} must be an object`);
    return;
  }

  for (const tokenName of tokenNames) {
    const value = record[tokenName];
    if (typeof value !== "string" || !predicate(value)) {
      errors.push(`${label}.${tokenName} must be ${valueDescription}`);
    }
  }
}

export function validateThemePreset(preset: unknown): string[] {
  const errors: string[] = [];
  if (!isRecord(preset)) return ["Theme preset must be an object"];
  if (typeof preset.id !== "string" || !THEME_ID.test(preset.id)) {
    errors.push("Theme preset id must be a non-empty kebab-case identifier");
  }
  if (typeof preset.name !== "string" || !preset.name.trim()) errors.push("Theme preset name is required");
  if (typeof preset.description !== "string") errors.push("Theme preset description must be a string");
  if (Object.prototype.hasOwnProperty.call(preset, "layout")) {
    errors.push("Theme preset must not include the legacy layout field; use layoutTokens and screen/slot overrides");
  }

  const tiers = preset.tokens;
  if (!isRecord(tiers)) {
    errors.push("Theme preset must declare a semantic token tier");
    return errors;
  }

  const semantic = tiers.semantic;
  const colorModes = isRecord(semantic) ? semantic.colors : undefined;
  const knownColors = new Set<string>();
  if (!isRecord(colorModes)) {
    errors.push("Theme preset semantic.colors must define light and dark modes");
  } else {
    for (const mode of ["light", "dark"] as const) {
      const colors = colorModes[mode];
      if (!isRecord(colors)) {
        errors.push(`Theme preset is missing semantic.colors.${mode}`);
        continue;
      }

      for (const token of REQUIRED_THEME_COLOR_TOKENS) {
        const value = colors[token];
        if (typeof value !== "string" || !HEX_COLOR.test(value)) {
          errors.push(`${mode}: ${token} must be an opaque six-digit hex color`);
        } else {
          knownColors.add(toKebabCase(token));
        }
      }

      for (const pair of REQUIRED_THEME_CONTRAST_PAIRS) {
        const foreground = colors[pair.foreground];
        const background = colors[pair.background];
        if (typeof foreground !== "string" || typeof background !== "string") continue;
        if (!HEX_COLOR.test(foreground) || !HEX_COLOR.test(background)) continue;

        const ratio = contrastRatio(foreground, background);
        if (ratio + Number.EPSILON < pair.minimum) {
          errors.push(
            `${mode}: ${pair.role} contrast is ${ratio.toFixed(2)}:1; requires at least ${pair.minimum}:1`,
          );
        }
      }
    }
  }

  const primitive = tiers.primitive;
  if (primitive !== undefined) {
    if (!isRecord(primitive)) {
      errors.push("Theme preset primitive tier must be an object when provided");
    } else {
      for (const [name, value] of Object.entries(primitive)) {
        if (!PRIMITIVE_NAME.test(name)) errors.push(`Invalid primitive token name: ${name}`);
        if (typeof value !== "string" || !HEX_COLOR.test(value)) {
          errors.push(`Primitive token ${name} must be an opaque six-digit hex color`);
        }
      }
    }
  }

  const component = tiers.component;
  if (component !== undefined) {
    if (!isRecord(component)) {
      errors.push("Theme preset component tier must be an object when provided");
    } else {
      for (const [name, value] of Object.entries(component)) {
        if (!COMPONENT_NAME.test(name)) errors.push(`Invalid component token name: ${name}`);
        if (typeof value !== "string") {
          errors.push(`Component token ${name} must alias a semantic color token`);
          continue;
        }
        const referencedColor = TOKEN_REFERENCE.exec(value)?.[1];
        if (!referencedColor || !knownColors.has(referencedColor)) {
          errors.push(`Component token ${name} must reference a required semantic color token`);
        }
      }
    }
  }

  const typography = preset.typography;
  if (!isRecord(typography)) {
    errors.push("Theme preset typography tokens are required");
  } else {
    for (const key of ["fontSans", "fontDisplay", "fontMono"] as const) {
      const value = typography[key];
      if (typeof value !== "string" || !FONT_STACK.test(value)) {
        errors.push(`Typography token ${key} must be a safe CSS font stack`);
      }
    }
    if (typeof typography.headingTracking !== "string" || !TRACKING.test(typography.headingTracking)) {
      errors.push("Typography token headingTracking must be a CSS length");
    }
    if (typeof typography.headingWeight !== "string" || !FONT_WEIGHT.test(typography.headingWeight)) {
      errors.push("Typography token headingWeight must be a supported font weight");
    }

    validateStringTokens(typography.fontSize, THEME_FONT_SIZE_STEPS, "Typography fontSize", (value) => CSS_LENGTH.test(value), "a CSS length", errors);
    validateStringTokens(typography.lineHeight, THEME_FONT_SIZE_STEPS, "Typography lineHeight", (value) => LINE_HEIGHT.test(value), "a CSS line-height", errors);
    validateStringTokens(typography.fontWeight, THEME_FONT_WEIGHT_NAMES, "Typography fontWeight", (value) => FONT_WEIGHT.test(value), "a supported font weight", errors);
    validateStringTokens(typography.tracking, THEME_TRACKING_NAMES, "Typography tracking", (value) => TRACKING.test(value), "a CSS length", errors);
    validateStringTokens(typography.leading, THEME_LEADING_NAMES, "Typography leading", (value) => LINE_HEIGHT.test(value), "a CSS line-height", errors);
    if (typeof typography.proseMaxWidth !== "string" || !CSS_LENGTH.test(typography.proseMaxWidth)) {
      errors.push("Typography proseMaxWidth must be a CSS length");
    }
  }

  const spacing = preset.spacing;
  if (!isRecord(spacing)) {
    errors.push("Theme preset spacing tokens are required");
  } else {
    validateStringTokens(spacing.primitive, THEME_SPACE_STEPS, "Spacing primitive", (value) => CSS_LENGTH.test(value), "a CSS length", errors);
    validateStringTokens(spacing, REQUIRED_THEME_SPACING_TOKENS, "Spacing", (value) => CSS_LENGTH.test(value), "a CSS length", errors);
  }

  const shape = preset.shape;
  if (!isRecord(shape)) {
    errors.push("Theme preset shape tokens are required");
  } else {
    validateStringTokens(shape, RADIUS_TOKEN_NAMES, "Shape", (value) => CSS_LENGTH.test(value), "a CSS length", errors);
    validateStringTokens(shape, BORDER_WIDTH_TOKEN_NAMES, "Shape", (value) => CSS_LENGTH.test(value), "a CSS length", errors);
  }

  const elevation = preset.elevation;
  if (!isRecord(elevation)) {
    errors.push("Theme preset elevation tokens are required");
  } else {
    validateStringTokens(elevation, REQUIRED_THEME_ELEVATION_TOKENS, "Elevation", isSafeBoxShadow, "a safe CSS box-shadow value", errors);
  }

  const motion = preset.motion;
  if (!isRecord(motion)) {
    errors.push("Theme preset motion tokens are required");
  } else {
    validateStringTokens(motion, DURATION_TOKEN_NAMES, "Motion", (value) => DURATION.test(value), "a CSS duration", errors);
    validateStringTokens(motion, EASING_TOKEN_NAMES, "Motion", (value) => TIMING_FUNCTION.test(value), "a CSS timing function", errors);
  }

  const layout = preset.layoutTokens;
  if (!isRecord(layout)) {
    errors.push("Theme preset layout tokens are required");
  } else {
    validateStringTokens(layout, REQUIRED_THEME_LAYOUT_LENGTH_TOKENS, "Layout", (value) => CSS_LENGTH.test(value), "a CSS length", errors);
    for (const key of REQUIRED_THEME_Z_INDEX_TOKENS) {
      const value = layout[key];
      if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
        errors.push(`Layout.${key} must be a non-negative integer`);
      }
    }
  }

  const density = preset.density;
  if (!isRecord(density)) {
    errors.push("Theme preset density tokens are required");
  } else {
    for (const mode of THEME_DENSITIES) {
      const geometry = density[mode];
      if (!isRecord(geometry)) {
        errors.push(`Theme preset density.${mode} geometry is required`);
        continue;
      }

      for (const token of REQUIRED_THEME_GEOMETRY_TOKENS) {
        const value = geometry[token];
        const valid = typeof value === "string" && CSS_LENGTH.test(value);
        if (!valid) errors.push(`Density.${mode}.${token} must be a CSS length`);
      }
    }
  }

  return errors;
}

export function assertValidThemePreset(preset: ThemePreset): void {
  const errors = validateThemePreset(preset);
  if (errors.length > 0) {
    throw new Error(`Invalid theme preset '${preset?.id ?? "unknown"}': ${errors.join("; ")}`);
  }
}
