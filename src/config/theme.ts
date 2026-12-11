/** Server-selected bundled theme configuration. */
export const activeThemeConfig = {
  activeTheme: "minimal-mono" as const,
  /**
   * Bundled packs activated at server start; THEME_PACKS env overrides this for tests.
   * The `bune-retail` pack is bundled and selectable; enable it by naming it here or
   * with `THEME_PACKS=bune-retail`. Naming it switches the default preset and
   * registers its slot overrides (the hero band).
   */
  themePacks: [] as string[],
};
