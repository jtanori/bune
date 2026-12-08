# ADR-016: Design Tokens and Theme Architecture
- **Status:** Accepted; amended by [ADR-034](./ADR-034-component-surface-token-architecture.md) on 2026-12-06
- **Context:** UI must be easily brandable without hardcoding decorative hex colors or arbitrary spacing.
- **Decision (original):** Tailwind CSS configured with semantic CSS variable tokens (`--background`, `--foreground`, `--primary`, etc.).
- **Amendments (ADR-034, implemented by ISS-200…ISS-205):**
  - The token vocabulary is `--surface-*`, `--fg-*`, `--brand-*`, `--action-*`, `--status-*`, `--border-*`, `--focus-*`, `--overlay-*`, `--skeleton-*`, `--chart-*` plus type/space/shape/elevation/motion/layout/geometry families. `--background`, `--foreground`, `--primary`, `--muted` and the other shim names survive only as temporary aliases in `src/app/globals.css` during migration (ISS-205).
  - Values are **not** edited in `globals.css`. They are typed in `src/themes/presets.ts` / `src/themes/packs/*` and compiled to the checked-in `src/themes/generated/themes.css` by `npm run theme:css`.
  - Theme selection is server-rendered `data-theme`/`data-mode`/`data-density` on `<html>` from allowlisted cookies; there is no inline `<style>` and no theme script.
- **Consequences:** appearance is changed by supplying tokens or a pack, not by editing components; `docs/specs/DESIGN-SYSTEM_SPEC.md` is normative for the full contract, and `docs/specs/THEMING_SPEC.md` §1.1 records what is actually shipped.
