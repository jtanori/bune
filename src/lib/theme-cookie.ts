import {
  BUNDLED_THEME_IDS,
  DEFAULT_THEME_ID,
  THEME_DENSITIES,
  THEME_MODES,
  type BundledThemeId,
  type ThemeDensity,
  type ThemeMode,
} from "@/themes/types";

export const THEME_COOKIE_NAMES = {
  theme: "commerce_theme",
  mode: "commerce_theme_mode",
  density: "commerce_theme_density",
} as const;

export type ThemeSettingName = keyof typeof THEME_COOKIE_NAMES;

export interface ThemeCookieValues {
  theme?: string;
  mode?: string;
  density?: string;
}

export interface InvalidThemeCookieFlags {
  theme: boolean;
  mode: boolean;
  density: boolean;
  defaultTheme: boolean;
}

export interface ResolvedThemeSettings {
  themeId: BundledThemeId;
  mode: ThemeMode;
  density: ThemeDensity;
  invalid: InvalidThemeCookieFlags;
}

export function isBundledThemeId(value: unknown): value is BundledThemeId {
  return typeof value === "string" && (BUNDLED_THEME_IDS as readonly string[]).includes(value);
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === "string" && (THEME_MODES as readonly string[]).includes(value);
}

export function isThemeDensity(value: unknown): value is ThemeDensity {
  return typeof value === "string" && (THEME_DENSITIES as readonly string[]).includes(value);
}

/** Resolve untrusted cookie values against closed build-time allowlists. */
export function resolveThemeSettings(
  cookies: ThemeCookieValues,
  configuredDefault: string = DEFAULT_THEME_ID,
): ResolvedThemeSettings {
  const invalidDefaultTheme = !isBundledThemeId(configuredDefault);
  const defaultTheme = invalidDefaultTheme ? DEFAULT_THEME_ID : configuredDefault;
  const invalid = {
    theme: cookies.theme !== undefined && !isBundledThemeId(cookies.theme),
    mode: cookies.mode !== undefined && !isThemeMode(cookies.mode),
    density: cookies.density !== undefined && !isThemeDensity(cookies.density),
    defaultTheme: invalidDefaultTheme,
  };

  return {
    themeId: isBundledThemeId(cookies.theme) ? cookies.theme : defaultTheme,
    // Storefront default is light. `system` remains an explicit cookie value;
    // a no-cookie or invalid cookie must not inherit a dark OS preference.
    mode: isThemeMode(cookies.mode) ? cookies.mode : "light",
    density: isThemeDensity(cookies.density) ? cookies.density : "comfortable",
    invalid,
  };
}

/** Persist only allowlisted settings; theme cookies are public presentation state, not auth. */
export function persistThemeSetting(name: ThemeSettingName, value: unknown): boolean {
  if (typeof document === "undefined") return false;

  const safeValue = name === "theme"
    ? isBundledThemeId(value) ? value : undefined
    : name === "mode"
      ? isThemeMode(value) ? value : undefined
      : isThemeDensity(value) ? value : undefined;
  if (!safeValue) return false;

  const secure = typeof window !== "undefined" && window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${THEME_COOKIE_NAMES[name]}=${encodeURIComponent(safeValue)}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  return true;
}
