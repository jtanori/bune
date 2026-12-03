import type { ThemeId, ThemePreset, ThemeColorTokens } from "./types";

export const minimalMonoTheme: ThemePreset = {
  id: "minimal-mono",
  name: "Minimal Monochrome",
  description: "High-contrast architectural monochrome with clean geometric lines and subtle borders.",
  light: {
    surfacePage: "#ffffff",
    surfaceCard: "#ffffff",
    surfaceElevated: "#fafafa",
    surfaceMuted: "#f5f5f5",
    fgDefault: "#171717",
    fgMuted: "#525252",
    fgSubtle: "#737373",
    fgInverse: "#ffffff",
    brandPrimary: "#171717",
    brandPrimaryHover: "#262626",
    brandPrimaryFg: "#ffffff",
    brandAccent: "#404040",
    borderSubtle: "#f5f5f5",
    borderDefault: "#e5e5e5",
    borderStrong: "#d4d4d4",
    statusSuccess: "#059669",
    statusWarning: "#d97706",
    statusError: "#e11d48",
    statusInfo: "#2563eb",
  },
  dark: {
    surfacePage: "#0a0a0a",
    surfaceCard: "#171717",
    surfaceElevated: "#262626",
    surfaceMuted: "#171717",
    fgDefault: "#f5f5f5",
    fgMuted: "#a3a3a3",
    fgSubtle: "#737373",
    fgInverse: "#0a0a0a",
    brandPrimary: "#ffffff",
    brandPrimaryHover: "#e5e5e5",
    brandPrimaryFg: "#0a0a0a",
    brandAccent: "#d4d4d4",
    borderSubtle: "#171717",
    borderDefault: "#262626",
    borderStrong: "#404040",
    statusSuccess: "#10b981",
    statusWarning: "#f59e0b",
    statusError: "#f43f5e",
    statusInfo: "#3b82f6",
  },
  typography: {
    fontSans: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Inter', sans-serif",
    fontDisplay: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Inter', sans-serif",
    fontMono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    headingTracking: "-0.025em",
    headingWeight: "700",
  },
  shape: {
    radiusSm: "0.375rem",
    radiusMd: "0.5rem",
    radiusLg: "0.75rem",
    radiusXl: "1rem",
    radiusFull: "9999px",
  },
  layout: {
    headerStyle: "minimal",
    heroVariant: "split",
    cardStyle: "minimal",
    showPromoBar: true,
    showTrustStrip: true,
    showBrandStory: true,
    showFaqPreview: true,
    showNewsletter: true,
  },
};

export const warmEditorialTheme: ThemePreset = {
  id: "warm-editorial",
  name: "Warm Editorial Atelier",
  description: "Warm ivory and sand surfaces paired with terracotta accents and editorial serif headings.",
  light: {
    surfacePage: "#faf7f2",
    surfaceCard: "#ffffff",
    surfaceElevated: "#f5efe6",
    surfaceMuted: "#efe8dc",
    fgDefault: "#292524",
    fgMuted: "#57534e",
    fgSubtle: "#78716c",
    fgInverse: "#faf7f2",
    brandPrimary: "#9a3412",
    brandPrimaryHover: "#7c2d12",
    brandPrimaryFg: "#ffffff",
    brandAccent: "#b45309",
    borderSubtle: "#efe8dc",
    borderDefault: "#e7decd",
    borderStrong: "#d6cbb5",
    statusSuccess: "#15803d",
    statusWarning: "#b45309",
    statusError: "#be123c",
    statusInfo: "#1d4ed8",
  },
  dark: {
    surfacePage: "#1c1917",
    surfaceCard: "#292524",
    surfaceElevated: "#44403c",
    surfaceMuted: "#292524",
    fgDefault: "#f5f5f4",
    fgMuted: "#a8a29e",
    fgSubtle: "#78716c",
    fgInverse: "#1c1917",
    brandPrimary: "#ea580c",
    brandPrimaryHover: "#f97316",
    brandPrimaryFg: "#ffffff",
    brandAccent: "#f59e0b",
    borderSubtle: "#292524",
    borderDefault: "#44403c",
    borderStrong: "#57534e",
    statusSuccess: "#22c55e",
    statusWarning: "#f59e0b",
    statusError: "#f43f5e",
    statusInfo: "#60a5fa",
  },
  typography: {
    fontSans: "ui-sans-serif, system-ui, -apple-system, 'Plus Jakarta Sans', sans-serif",
    fontDisplay: "Georgia, Cambria, 'Playfair Display', 'Times New Roman', Times, serif",
    fontMono: "ui-monospace, SFMono-Regular, Menlo, monospace",
    headingTracking: "-0.015em",
    headingWeight: "600",
  },
  shape: {
    radiusSm: "0.5rem",
    radiusMd: "0.75rem",
    radiusLg: "1rem",
    radiusXl: "1.5rem",
    radiusFull: "9999px",
  },
  layout: {
    headerStyle: "centered",
    heroVariant: "editorial",
    cardStyle: "bordered",
    showPromoBar: true,
    showTrustStrip: true,
    showBrandStory: true,
    showFaqPreview: true,
    showNewsletter: true,
  },
};

export const cyberModernTheme: ThemePreset = {
  id: "cyber-modern",
  name: "Cyber Technical",
  description: "High-precision slate and carbon surfaces with emerald technical accents and sharp geometry.",
  light: {
    surfacePage: "#f8fafc",
    surfaceCard: "#ffffff",
    surfaceElevated: "#f1f5f9",
    surfaceMuted: "#e2e8f0",
    fgDefault: "#0f172a",
    fgMuted: "#475569",
    fgSubtle: "#64748b",
    fgInverse: "#f8fafc",
    brandPrimary: "#059669",
    brandPrimaryHover: "#047857",
    brandPrimaryFg: "#ffffff",
    brandAccent: "#0284c7",
    borderSubtle: "#f1f5f9",
    borderDefault: "#cbd5e1",
    borderStrong: "#94a3b8",
    statusSuccess: "#059669",
    statusWarning: "#d97706",
    statusError: "#e11d48",
    statusInfo: "#0284c7",
  },
  dark: {
    surfacePage: "#090d16",
    surfaceCard: "#0f172a",
    surfaceElevated: "#1e293b",
    surfaceMuted: "#1e293b",
    fgDefault: "#f8fafc",
    fgMuted: "#94a3b8",
    fgSubtle: "#64748b",
    fgInverse: "#090d16",
    brandPrimary: "#10b981",
    brandPrimaryHover: "#34d399",
    brandPrimaryFg: "#090d16",
    brandAccent: "#38bdf8",
    borderSubtle: "#1e293b",
    borderDefault: "#334155",
    borderStrong: "#475569",
    statusSuccess: "#10b981",
    statusWarning: "#f59e0b",
    statusError: "#f43f5e",
    statusInfo: "#38bdf8",
  },
  typography: {
    fontSans: "ui-sans-serif, system-ui, -apple-system, 'Inter', sans-serif",
    fontDisplay: "ui-monospace, SFMono-Regular, 'JetBrains Mono', Menlo, monospace",
    fontMono: "ui-monospace, SFMono-Regular, 'JetBrains Mono', Menlo, monospace",
    headingTracking: "-0.03em",
    headingWeight: "700",
  },
  shape: {
    radiusSm: "0.125rem",
    radiusMd: "0.25rem",
    radiusLg: "0.375rem",
    radiusXl: "0.5rem",
    radiusFull: "9999px",
  },
  layout: {
    headerStyle: "bordered",
    heroVariant: "split",
    cardStyle: "elevated",
    showPromoBar: true,
    showTrustStrip: true,
    showBrandStory: true,
    showFaqPreview: true,
    showNewsletter: true,
  },
};

export const THEME_PRESETS: Record<string, ThemePreset> = {
  "minimal-mono": minimalMonoTheme,
  "warm-editorial": warmEditorialTheme,
  "cyber-modern": cyberModernTheme,
};

const customThemePresets = new Map<string, ThemePreset>();

export function registerThemePreset(preset: ThemePreset): void {
  if (preset?.id) customThemePresets.set(preset.id, preset);
}

export function clearRegisteredThemePresets(): void {
  customThemePresets.clear();
}

export function getThemePreset(themeId?: string): ThemePreset {
  if (themeId) {
    const custom = customThemePresets.get(themeId);
    if (custom) return custom;
    const preset = THEME_PRESETS[themeId];
    if (preset) return preset;
  }
  return minimalMonoTheme;
}

function serializeColorTokens(colors: ThemeColorTokens): string {
  return [
    `--surface-page: ${colors.surfacePage};`,
    `--surface-card: ${colors.surfaceCard};`,
    `--surface-elevated: ${colors.surfaceElevated};`,
    `--surface-muted: ${colors.surfaceMuted};`,
    `--fg-default: ${colors.fgDefault};`,
    `--fg-muted: ${colors.fgMuted};`,
    `--fg-subtle: ${colors.fgSubtle};`,
    `--fg-inverse: ${colors.fgInverse};`,
    `--brand-primary: ${colors.brandPrimary};`,
    `--brand-primary-hover: ${colors.brandPrimaryHover};`,
    `--brand-primary-fg: ${colors.brandPrimaryFg};`,
    `--brand-accent: ${colors.brandAccent};`,
    `--border-subtle: ${colors.borderSubtle};`,
    `--border-default: ${colors.borderDefault};`,
    `--border-strong: ${colors.borderStrong};`,
    `--status-success: ${colors.statusSuccess};`,
    `--status-warning: ${colors.statusWarning};`,
    `--status-error: ${colors.statusError};`,
    `--status-info: ${colors.statusInfo};`,
  ].join(" ");
}

export function generateThemeCssVariables(preset: ThemePreset): string {
  const sharedTokens = [
    `--font-sans: ${preset.typography.fontSans};`,
    `--font-display: ${preset.typography.fontDisplay};`,
    `--font-mono: ${preset.typography.fontMono};`,
    `--heading-tracking: ${preset.typography.headingTracking};`,
    `--heading-weight: ${preset.typography.headingWeight};`,
    `--radius-sm: ${preset.shape.radiusSm};`,
    `--radius-md: ${preset.shape.radiusMd};`,
    `--radius-lg: ${preset.shape.radiusLg};`,
    `--radius-xl: ${preset.shape.radiusXl};`,
    `--radius-full: ${preset.shape.radiusFull};`,
  ].join(" ");

  return `:root { ${serializeColorTokens(preset.light)} ${sharedTokens} } .dark { ${serializeColorTokens(preset.dark)} }`;
}
