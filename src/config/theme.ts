/** Server-selected bundled theme configuration. */
export const activeThemeConfig = {
  activeTheme: "minimal-mono" as const,
  /** Bundled packs activated at server start; THEME_PACKS env overrides this for tests. */
  themePacks: [] as string[],
};
