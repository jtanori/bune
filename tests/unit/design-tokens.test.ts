import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import tailwindConfig from "../../tailwind.config";
import { contrastRatio, hexToRgbChannels } from "../../src/themes/color-contrast";
import { generateThemeCss } from "../../src/themes/css-generator";
import { BUNDLED_THEME_PRESETS } from "../../src/themes/preset-catalog";
import {
  BUNDLED_THEME_IDS,
  REQUIRED_THEME_COLOR_TOKENS,
  REQUIRED_THEME_ELEVATION_TOKENS,
  REQUIRED_THEME_GEOMETRY_TOKENS,
  REQUIRED_THEME_LAYOUT_LENGTH_TOKENS,
  REQUIRED_THEME_MOTION_TOKENS,
  REQUIRED_THEME_SHAPE_TOKENS,
  REQUIRED_THEME_SPACING_TOKENS,
  REQUIRED_THEME_Z_INDEX_TOKENS,
  THEME_DENSITIES,
  THEME_FONT_SIZE_STEPS,
  THEME_FONT_WEIGHT_NAMES,
  THEME_LEADING_NAMES,
  THEME_SPACE_STEPS,
  THEME_TRACKING_NAMES,
  type ThemeColorTokens,
} from "../../src/themes/types";
import {
  REQUIRED_THEME_CONTRAST_PAIRS,
  validateThemePreset,
} from "../../src/themes/token-validation";
import {
  resolveThemeSettings,
  THEME_COOKIE_NAMES,
  persistThemeSetting,
} from "../../src/lib/theme-cookie";

const GENERATED_CSS_PATH = path.resolve(process.cwd(), "src/themes/generated/themes.css");

function kebabCase(value: string): string {
  return value
    .replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
    .replace(/([a-z])([0-9])/g, "$1-$2");
}

function cssRule(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const end = css.indexOf("\n}", start);
  return css.slice(start, end);
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(entryPath);
    return /\.(?:ts|tsx)$/.test(entry.name) ? [entryPath] : [];
  });
}

function nestedStringValues(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(nestedStringValues);
  if (typeof value === "object" && value !== null) {
    return Object.values(value as Record<string, unknown>).flatMap(nestedStringValues);
  }
  return [];
}

const colorTokenKeys = Object.keys(BUNDLED_THEME_PRESETS[0]!.tokens.semantic.colors.light).sort();
const requiredColorTokenKeys = [...REQUIRED_THEME_COLOR_TOKENS].sort();

describe("design token contract", () => {
  it("keeps the required color list exhaustive and presets aligned with the CSS cookie allowlist", () => {
    expect(requiredColorTokenKeys).toEqual(colorTokenKeys);
    expect(BUNDLED_THEME_PRESETS.map(({ id }) => id).sort()).toEqual([...BUNDLED_THEME_IDS].sort());

    for (const preset of BUNDLED_THEME_PRESETS) {
      expect(validateThemePreset(preset), preset.id).toEqual([]);
    }
  });

  it("validates every bundled preset's required tokens in light and dark", () => {
    for (const preset of BUNDLED_THEME_PRESETS) {
      for (const mode of ["light", "dark"] as const) {
        const colors: ThemeColorTokens = preset.tokens.semantic.colors[mode];
        expect(Object.keys(colors).sort(), `${preset.id} ${mode}`).toEqual(requiredColorTokenKeys);
        for (const token of REQUIRED_THEME_COLOR_TOKENS) {
          expect(colors[token], `${preset.id} ${mode} ${token}`).toMatch(/^#[\da-f]{6}$/i);
        }
      }
    }
  });

  it("maps every required semantic color to an opacity-capable Tailwind color", () => {
    const colorMappings = nestedStringValues(tailwindConfig.theme?.extend?.colors);
    for (const token of REQUIRED_THEME_COLOR_TOKENS) {
      expect(
        colorMappings.some((mapping) => mapping.includes(`--${kebabCase(token)}-rgb`)),
        token,
      ).toBe(true);
    }
  });

  it("covers every required §3.3 token family for each preset and density", () => {
    for (const preset of BUNDLED_THEME_PRESETS) {
      const typography = preset.typography;
      expect(Object.keys(typography.fontSize).sort()).toEqual([...THEME_FONT_SIZE_STEPS].sort());
      expect(Object.keys(typography.lineHeight).sort()).toEqual([...THEME_FONT_SIZE_STEPS].sort());
      expect(Object.keys(typography.fontWeight).sort()).toEqual(
        [...THEME_FONT_WEIGHT_NAMES].sort(),
      );
      expect(Object.keys(typography.tracking).sort()).toEqual([...THEME_TRACKING_NAMES].sort());
      expect(Object.keys(typography.leading).sort()).toEqual([...THEME_LEADING_NAMES].sort());

      expect(Object.keys(preset.spacing.primitive).sort()).toEqual([...THEME_SPACE_STEPS].sort());
      expect(
        Object.keys(preset.spacing)
          .filter((key) => key !== "primitive")
          .sort(),
      ).toEqual([...REQUIRED_THEME_SPACING_TOKENS].sort());
      expect(Object.keys(preset.shape).sort()).toEqual([...REQUIRED_THEME_SHAPE_TOKENS].sort());
      expect(Object.keys(preset.elevation).sort()).toEqual(
        [...REQUIRED_THEME_ELEVATION_TOKENS].sort(),
      );
      expect(Object.keys(preset.motion).sort()).toEqual([...REQUIRED_THEME_MOTION_TOKENS].sort());
      expect(Object.keys(preset.layoutTokens).sort()).toEqual(
        [...REQUIRED_THEME_LAYOUT_LENGTH_TOKENS, ...REQUIRED_THEME_Z_INDEX_TOKENS].sort(),
      );

      for (const density of THEME_DENSITIES) {
        expect(Object.keys(preset.density[density]).sort()).toEqual(
          [...REQUIRED_THEME_GEOMETRY_TOKENS].sort(),
        );
      }
    }
  });

  for (const preset of BUNDLED_THEME_PRESETS) {
    for (const mode of ["light", "dark"] as const) {
      describe(`${preset.id} / ${mode} contrast`, () => {
        it.each(REQUIRED_THEME_CONTRAST_PAIRS)("$role ($minimum:1 minimum)", (pair) => {
          const colors = preset.tokens.semantic.colors[mode];
          const ratio = contrastRatio(colors[pair.foreground], colors[pair.background]);
          expect(
            ratio,
            `${pair.foreground}/${pair.background}: ${ratio.toFixed(2)}:1`,
          ).toBeGreaterThanOrEqual(pair.minimum);
        });
      });
    }
  }

  it("rejects missing required tokens, legacy layout metadata, and unsafe theme values", () => {
    const legacyLayout = {
      ...BUNDLED_THEME_PRESETS[0]!,
      layout: { showNewsletter: false },
    };
    expect(validateThemePreset(legacyLayout)).toContain(
      "Theme preset must not include the legacy layout field; use layoutTokens and screen/slot overrides",
    );

    const incomplete = structuredClone(BUNDLED_THEME_PRESETS[0]!);
    delete (incomplete.typography.fontSize as Partial<Record<string, string>>)["3xs"];
    expect(validateThemePreset(incomplete)).toContain(
      "Typography fontSize.3xs must be a CSS length",
    );

    const unsafe = {
      ...BUNDLED_THEME_PRESETS[0]!,
      elevation: {
        ...BUNDLED_THEME_PRESETS[0]!.elevation,
        shadowMd: "0 0 1px #000000; background: url(javascript:alert(1))",
      },
    };
    expect(validateThemePreset(unsafe)).toContain(
      "Elevation.shadowMd must be a safe CSS box-shadow value",
    );
  });

  it("emits a raw CSS variable and RGB channel companion for every color in every theme mode", () => {
    const css = generateThemeCss(BUNDLED_THEME_PRESETS);
    for (const preset of BUNDLED_THEME_PRESETS) {
      for (const mode of ["light", "dark"] as const) {
        const selector = `:root[data-theme="${preset.id}"][data-mode="${mode}"]`;
        const start = css.indexOf(selector);
        expect(start, selector).toBeGreaterThanOrEqual(0);
        const end = css.indexOf("\n}", start);
        const block = css.slice(start, end);
        const colors = preset.tokens.semantic.colors[mode];

        for (const token of REQUIRED_THEME_COLOR_TOKENS) {
          const name = kebabCase(token);
          expect(block).toContain(`--${name}: ${colors[token]};`);
          expect(block).toContain(`--${name}-rgb: ${hexToRgbChannels(colors[token])};`);
        }
      }
    }
  });

  it("emits every shared §3.3 token as CSS for each theme and both densities", () => {
    const css = generateThemeCss(BUNDLED_THEME_PRESETS);

    for (const preset of BUNDLED_THEME_PRESETS) {
      const shared = cssRule(css, `:root[data-theme="${preset.id}"]`);
      const typography = preset.typography;
      for (const [name, value] of Object.entries(typography.fontSize)) {
        expect(shared).toContain(`--text-${name}: ${value};`);
      }
      for (const [name, value] of Object.entries(typography.lineHeight)) {
        expect(shared).toContain(`--text-${name}-leading: ${value};`);
      }
      for (const [name, value] of Object.entries(typography.fontWeight)) {
        expect(shared).toContain(`--weight-${name}: ${value};`);
      }
      for (const [name, value] of Object.entries(typography.tracking)) {
        expect(shared).toContain(`--tracking-${name}: ${value};`);
      }
      for (const [name, value] of Object.entries(typography.leading)) {
        expect(shared).toContain(`--leading-${name}: ${value};`);
      }
      expect(shared).toContain(`--prose-max-width: ${typography.proseMaxWidth};`);

      for (const step of THEME_SPACE_STEPS) {
        expect(shared).toContain(`--space-${step}: ${preset.spacing.primitive[step]};`);
      }
      for (const token of REQUIRED_THEME_SPACING_TOKENS) {
        expect(shared).toContain(`--space-${kebabCase(token)}: ${preset.spacing[token]};`);
      }
      for (const group of [preset.shape, preset.elevation, preset.motion, preset.layoutTokens]) {
        for (const [name, value] of Object.entries(group)) {
          expect(shared).toContain(`--${kebabCase(name)}: ${value};`);
        }
      }

      const comfortable = preset.density.comfortable;
      for (const [name, value] of Object.entries(comfortable)) {
        expect(shared).toContain(`--${kebabCase(name)}: ${value};`);
      }
      const compact = cssRule(css, `:root[data-theme="${preset.id}"][data-density="compact"]`);
      for (const [name, value] of Object.entries(preset.density.compact)) {
        expect(compact).toContain(`--${kebabCase(name)}: ${value};`);
      }
    }
  });

  it("generates deterministic CSS that matches the checked-in artifact", () => {
    const first = generateThemeCss(BUNDLED_THEME_PRESETS);
    const second = generateThemeCss(BUNDLED_THEME_PRESETS);
    const checkedIn = readFileSync(GENERATED_CSS_PATH, "utf8");
    expect(second).toBe(first);
    expect(checkedIn).toBe(first);
    expect(first).not.toContain(".dark {");
    expect(first).toContain("@media (prefers-color-scheme: dark)");
  });

  it("honors reduced-motion preferences through the duration token", () => {
    const globalStyles = readFileSync(path.resolve(process.cwd(), "src/app/globals.css"), "utf8");
    expect(globalStyles).toContain("@media (prefers-reduced-motion: reduce)");
    expect(globalStyles).toContain("transition-duration: var(--duration-instant) !important");
    expect(globalStyles).toContain("animation-duration: var(--duration-instant) !important");
  });

  it("compiles alpha utilities and every token family to generated CSS variables", async () => {
    const tokenUtilities = [
      ...THEME_FONT_SIZE_STEPS.map((step) => `text-${step}`),
      ...THEME_FONT_WEIGHT_NAMES.map((weight) => `font-${weight}`),
      ...THEME_TRACKING_NAMES.map((tracking) => `tracking-${tracking}`),
      ...THEME_LEADING_NAMES.map((leading) => `leading-${leading}`),
      ...THEME_SPACE_STEPS.map((step) => `p-${step}`),
      "font-normal font-heading tracking-heading font-sans font-display font-mono",
      "p-gutter p-page-x p-page-y p-section p-stack p-inline p-card p-field p-control p-control-x p-control-padding p-card-padding p-table-x p-table-y",
      "rounded-none rounded-xs rounded-sm rounded-md rounded-lg rounded-xl rounded-2xl rounded-full rounded-control rounded-card rounded-overlay rounded-pill rounded-skeleton",
      "border-0 border-1 border-2 border-control ring-0 ring-1 ring-2 ring-offset-0 ring-offset-1 ring-offset-2",
      "shadow-xs shadow-sm shadow-md shadow-lg shadow-xl shadow-overlay shadow-focus",
      "duration-instant duration-fast duration-base duration-slow ease-standard ease-emphasized ease-exit",
      "max-w-narrow max-w-default max-w-wide max-w-full max-w-page max-w-content max-w-prose max-w-dialog-sm max-w-dialog-md max-w-dialog-lg",
      "h-header h-control-sm h-control-md h-control-lg h-table-row h-badge h-icon-sm h-icon-md h-icon-lg h-avatar-sm h-avatar-md h-avatar-lg",
      "w-icon-sm w-icon-md w-icon-lg w-avatar-sm w-avatar-md w-avatar-lg z-sticky z-overlay z-modal z-toast",
      "bg-surface-page bg-surface-card bg-surface-elevated text-fg-default text-fg-muted",
      "bg-brand-primary text-brand-primary-fg hover:bg-brand-primary-hover bg-action-secondary text-action-secondary-fg",
      "bg-status-success-bg text-status-success-fg border-status-warning-border ring-focus bg-overlay-backdrop",
      "bg-skeleton-base bg-chart-1 bg-selection-bg text-selection-fg",
    ].join(" ");
    const content = `
      <main class="${tokenUtilities} bg-surface-card/80 text-fg-default border border-border-default rounded-card font-display p-card max-w-page">
        <button class="bg-brand-primary text-brand-primary-fg hover:bg-brand-primary-hover focus-visible:ring-focus shadow-xs">Go</button>
        <input class="h-control-sm text-3xs leading-relaxed px-control-padding border-control ring-offset-2" />
        <div class="duration-fast ease-standard z-sticky max-w-dialog-md max-w-prose rounded-skeleton ring-2 p-gutter h-header w-icon-sm h-avatar-md"></div>
      </main>
      <button class="bg-primary-600">Retired</button>
    `;
    const config = {
      ...tailwindConfig,
      content: [{ raw: content, extension: "html" }],
    };
    const result = await postcss([tailwindcss(config)]).process("@tailwind utilities;", {
      from: undefined,
    });
    const mappedTokenVariables = [
      "font-sans",
      "font-display",
      "font-mono",
      "heading-weight",
      "heading-tracking",
      "prose-max-width",
      ...THEME_FONT_SIZE_STEPS.flatMap((step) => [`text-${step}`, `text-${step}-leading`]),
      ...THEME_FONT_WEIGHT_NAMES.map((weight) => `weight-${weight}`),
      ...THEME_TRACKING_NAMES.map((tracking) => `tracking-${tracking}`),
      ...THEME_LEADING_NAMES.map((leading) => `leading-${leading}`),
      ...THEME_SPACE_STEPS.map((step) => `space-${step}`),
      ...REQUIRED_THEME_SPACING_TOKENS.map((name) => `space-${kebabCase(name)}`),
      ...REQUIRED_THEME_SHAPE_TOKENS.map(kebabCase),
      ...REQUIRED_THEME_ELEVATION_TOKENS.map(kebabCase),
      ...REQUIRED_THEME_MOTION_TOKENS.map(kebabCase),
      ...REQUIRED_THEME_LAYOUT_LENGTH_TOKENS.map(kebabCase),
      ...REQUIRED_THEME_Z_INDEX_TOKENS.map(kebabCase),
      ...REQUIRED_THEME_GEOMETRY_TOKENS.map(kebabCase),
    ];
    for (const variable of mappedTokenVariables) {
      expect(result.css, `Tailwind mapping for --${variable}`).toContain(`var(--${variable})`);
    }

    expect(result.css).toContain(".bg-surface-card\\/80");
    expect(result.css).toContain("rgb(var(--surface-card-rgb) / 0.8)");
    expect(result.css).toContain("rgb(var(--brand-primary-rgb) / var(--tw-bg-opacity, 1))");
    expect(result.css).toContain("rgb(var(--focus-ring-rgb) / var(--tw-ring-opacity, 1))");
    expect(result.css).toContain("padding: var(--space-card)");
    expect(result.css).toContain("max-width: var(--container-wide)");
    expect(result.css).toContain("height: var(--control-height-sm)");
    expect(result.css).toContain("font-size: var(--text-3xs)");
    expect(result.css).toContain("font-family: var(--font-display)");
    expect(result.css).toContain("font-family: var(--font-mono)");
    expect(result.css).toContain("letter-spacing: var(--tracking-wide)");
    expect(result.css).toContain("font-weight: var(--weight-regular)");
    expect(result.css).toContain("font-weight: var(--heading-weight)");
    expect(result.css).toContain("letter-spacing: var(--heading-tracking)");
    expect(result.css).toContain("max-width: var(--prose-max-width)");
    expect(result.css).toContain("padding: var(--gutter-x)");
    expect(result.css).toContain("height: var(--header-height)");
    expect(result.css).toContain("box-shadow: var(--tw-ring-offset-shadow");
    expect(result.css).toContain("var(--tw-shadow)");
    expect(result.css).toContain("transition-duration: var(--duration-fast)");
    expect(result.css).toContain("transition-timing-function: var(--ease-standard)");
    expect(result.css).toContain("z-index: var(--z-sticky)");
    expect(result.css).toContain("padding-left: var(--control-padding-x)");
    expect(result.css).toContain("border-width: var(--border-width-control)");
    expect(result.css).toContain("--tw-ring-offset-width: var(--ring-offset)");
    expect(result.css).toContain("max-width: var(--dialog-width-md)");
    expect(result.css).toContain("border-radius: var(--skeleton-radius)");
    expect(result.css).toContain("width: var(--icon-sm)");
    expect(result.css).toContain("height: var(--avatar-md)");
    expect(result.css).not.toContain(".bg-primary-600");
  });

  it("contains no retired undefined semantic color utilities in application source", () => {
    const retiredUtility =
      /\b(?:bg|text|border|ring|outline)-(?:primary(?:-(?:\d+|foreground))?|background|foreground|muted(?:-foreground)?|surface-foreground)(?:\/[\d.]+)?\b/;
    const matches = sourceFiles(path.resolve(process.cwd(), "src")).flatMap((file) => {
      const text = readFileSync(file, "utf8");
      return [...text.matchAll(new RegExp(retiredUtility.source, "g"))].map(
        (match) => `${path.relative(process.cwd(), file)}: ${match[0]}`,
      );
    });
    expect(matches).toEqual([]);
  });

  it("resolves theme cookies against the closed preset, mode, and density allowlists", () => {
    expect(THEME_COOKIE_NAMES).toEqual({
      theme: "commerce_theme",
      mode: "commerce_theme_mode",
      density: "commerce_theme_density",
    });
    expect(resolveThemeSettings({}, "warm-editorial")).toMatchObject({
      themeId: "warm-editorial",
      mode: "light",
      density: "comfortable",
    });
    expect(resolveThemeSettings({ mode: "system" })).toMatchObject({ mode: "system" });
    expect(resolveThemeSettings({ mode: "dark" })).toMatchObject({ mode: "dark" });

    const invalid = resolveThemeSettings(
      { theme: "../../injected", mode: "sepia", density: "huge" },
      "unknown-default",
    );
    expect(invalid).toMatchObject({
      themeId: "minimal-mono",
      mode: "light",
      density: "comfortable",
      invalid: { theme: true, mode: true, density: true, defaultTheme: true },
    });
    expect(persistThemeSetting("theme", "not-bundled")).toBe(false);
  });
});
