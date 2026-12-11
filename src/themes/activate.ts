import { activeThemeConfig } from "@/config/theme";
import { atelierSampleThemePack } from "./packs/atelier-sample";
import { buneRetailThemePack } from "./packs/bune-retail";
import { editorialReferenceScreensPack } from "./screens-packs/editorial-reference";
import { registerThemePack } from "./pack-loader";
import { registerCommerceScreensPack, clearCommerceScreens } from "./screen-registry";
import { clearSlotOverrides } from "./slot-registry";
import { clearRegisteredThemePresets, getThemePreset } from "./presets";
import type { ThemePreset } from "./types";

const BUNDLED_THEME_PACKS = {
  "atelier-sample": atelierSampleThemePack,
  "bune-retail": buneRetailThemePack,
} as const;
const BUNDLED_SCREEN_PACKS = { "editorial-reference": editorialReferenceScreensPack } as const;

export function resolveActivePackNames(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = env.THEME_PACKS?.trim();
  if (raw) return raw.split(",").map((name) => name.trim()).filter(Boolean);
  return activeThemeConfig.themePacks ?? [];
}

let activatedNames: string[] | null = null;

/**
 * Registers bundled theme/screen packs selected by config or THEME_PACKS.
 * Idempotent per process; registries are module-global on the server.
 */
export function activateThemePacks(): string[] {
  if (activatedNames) return activatedNames;

  const names = resolveActivePackNames();
  clearSlotOverrides();
  clearCommerceScreens();
  clearRegisteredThemePresets();

  for (const name of names) {
    const themePack = BUNDLED_THEME_PACKS[name as keyof typeof BUNDLED_THEME_PACKS];
    if (themePack) registerThemePack(themePack);
    const screensPack = BUNDLED_SCREEN_PACKS[name as keyof typeof BUNDLED_SCREEN_PACKS];
    if (screensPack) registerCommerceScreensPack(screensPack);
  }

  activatedNames = names;
  return names;
}

export function resetThemeActivationForTests(): void {
  activatedNames = null;
}

export function getActiveThemePreset(): ThemePreset | undefined {
  for (const name of resolveActivePackNames()) {
    const pack = BUNDLED_THEME_PACKS[name as keyof typeof BUNDLED_THEME_PACKS];
    if (pack?.preset) return pack.preset;
  }
  return getThemePreset(activeThemeConfig.activeTheme);
}
