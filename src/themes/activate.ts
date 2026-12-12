import { activeThemeConfig } from "@/config/theme";
import { atelierSampleThemePack } from "./packs/atelier-sample";
import { buneRetailThemePack } from "./packs/bune-retail";
import { editorialReferenceScreensPack } from "./screens-packs/editorial-reference";
import { registerThemePack } from "./pack-loader";
import { registerCommerceScreensPack, clearCommerceScreens } from "./screen-registry";
import { clearSlotOverrides } from "./slot-registry";
import { clearRegisteredThemePresets, getThemePreset } from "./presets";
import { BUNDLED_THEME_OPTIONS, type ThemePreset } from "./types";
import { resolveThemeSettings, type ThemeCookieValues } from "@/lib/theme-cookie";

const BUNDLED_THEME_PACKS = {
  "atelier-sample": atelierSampleThemePack,
  "bune-retail": buneRetailThemePack,
} as const;
const BUNDLED_SCREEN_PACKS = { "editorial-reference": editorialReferenceScreensPack } as const;

export function resolveActivePackNames(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = env.THEME_PACKS?.trim();
  if (!raw) return activeThemeConfig.themePacks;
  if (raw === "none") return [];
  const names = raw
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  // A first-preset / last-slot hybrid isn't a valid Bune deployment. Don't
  // let a typo or a conflicting list silently disable the configured brand.
  if (
    !names.length ||
    names.some(
      (name) =>
        !Object.hasOwn(BUNDLED_THEME_PACKS, name) && !Object.hasOwn(BUNDLED_SCREEN_PACKS, name),
    ) ||
    (names.includes(buneRetailThemePack.name) && names.length !== 1)
  ) {
    console.warn("Invalid THEME_PACKS selection; using configured storefront packs.");
    return activeThemeConfig.themePacks;
  }
  return names;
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
  for (const name of activateThemePacks()) {
    const pack = BUNDLED_THEME_PACKS[name as keyof typeof BUNDLED_THEME_PACKS];
    if (pack?.preset) return pack.preset;
  }
  return getThemePreset(activeThemeConfig.activeTheme);
}

/** One startup selection drives both the server HTML and client switcher allowlist. */
export function resolveStorefrontTheme(cookies: ThemeCookieValues) {
  const preset = getActiveThemePreset();
  const settings = resolveThemeSettings(cookies, preset?.id);
  if (preset?.id !== buneRetailThemePack.name)
    return { ...settings, availableThemes: BUNDLED_THEME_OPTIONS };
  return {
    ...settings,
    themeId: "bune-retail" as const,
    availableThemes: BUNDLED_THEME_OPTIONS.filter((theme) => theme.id === preset.id),
  };
}
