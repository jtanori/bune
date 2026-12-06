/**
 * Shared class fragments for form/action atoms.
 *
 * Every value here is a semantic token utility (DESIGN-SYSTEM_SPEC.md §3.4):
 * no palette class, no hex, no `dark:` variant, no arbitrary value. Centralising
 * them keeps focus, disabled, and control geometry identical across Button,
 * Input, Textarea, Select, and the choice controls — a visual decision used
 * twice is a token, and this file is where the utilities that consume those
 * tokens live so they cannot drift.
 */

/** Visible focus ring: never removed, always token-driven. */
export const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus-offset";

/** Disabled appearance: token surfaces and foregrounds, never opacity tricks. */
export const disabledStyles = "disabled:cursor-not-allowed disabled:bg-surface-disabled";

/** Shared control frame: border, radius, foreground, and transition. */
export const controlFrame =
  "rounded-control border-control border-border-default bg-surface-card text-fg-default placeholder:text-fg-subtle transition-colors duration-fast ease-standard";

/** Control heights and horizontal padding, keyed by the public `size` union. */
export const controlSize = {
  sm: "h-control-sm px-control-padding text-sm",
  md: "h-control-md px-control-padding text-sm",
  lg: "h-control-lg px-control-padding text-base",
} as const;

/** Multi-line control geometry: rows drive height, padding stays horizontal. */
export const textareaSize = {
  sm: "px-control-padding py-1 text-sm",
  md: "px-control-padding py-2 text-sm",
  lg: "px-control-padding py-3 text-base",
} as const;

/** Invalid state shared by every form control. */
export const invalidStyles =
  "border-status-error-border focus-visible:ring-status-error aria-invalid:border-status-error-border";

/** Square hit-area heights for icon-only controls (>= 24px targets). */
export const squareSize = {
  sm: "h-control-sm aspect-square",
  md: "h-control-md aspect-square",
  lg: "h-control-lg aspect-square",
} as const;

/** Glyph sizes for decorative icons inside a control. */
export const glyphSize = {
  sm: "h-icon-sm w-icon-sm",
  md: "h-icon-md w-icon-md",
  lg: "h-icon-lg w-icon-lg",
} as const;
