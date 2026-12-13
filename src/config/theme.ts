/** Server-selected bundled packs. The fallback still applies to explicitly pack-free deployments. */
export const activeThemeConfig = {
  activeTheme: "minimal-mono" as const,
  /** THEME_PACKS can select another bundled deployment or `none` at process start. */
  themePacks: ["bune-retail"],
};
