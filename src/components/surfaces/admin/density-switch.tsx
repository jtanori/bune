"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { THEME_DENSITIES, type ThemeDensity } from "@/themes/types";
import { useStoreTheme } from "@/themes/theme-provider";

/**
 * DensitySwitch — the admin chrome's compact/comfortable control.
 *
 * Contract: ISS-203 AC-04 ("density switch works, `data-density="compact"`")
 * and DESIGN-SYSTEM-SPEC.md §3.6 / §5.6 ("the admin shell must be
 * density-aware"). Density is a **global** presentation setting, not a
 * per-surface prop: it is resolved from the `commerce_theme_density` cookie by
 * the locale layout, rendered on `<html data-density>`, and every geometry token
 * (`--control-height-*`, `--card-padding`, `--table-row-height`, `--badge-height`)
 * switches with it in the generated `themes.css`.
 *
 * This control only calls the existing `ThemeProvider.setDensity`, which
 * validates the value against `THEME_DENSITIES`, updates the root attribute, and
 * persists the cookie. There is no new cookie, no new context, and no per-page
 * state.
 *
 * Copy comes from the route (`label`, `options`) so the control performs no
 * i18n lookup.
 */
export interface DensitySwitchProps {
  /** Visible or screen-reader label for the group, e.g. "Display density". */
  label: string;
  /** Localized option labels, keyed by the closed density union. */
  options: Readonly<Record<ThemeDensity, string>>;
  /** Rendered next to the label; optional. */
  className?: string;
  "data-testid"?: string;
}

export function DensitySwitch({
  label,
  options,
  className,
  "data-testid": testId = "density-switch",
}: DensitySwitchProps) {
  const { density, setDensity } = useStoreTheme();
  const groupId = React.useId();

  return (
    <fieldset
      data-slot="density-switch"
      data-density={density}
      data-testid={testId}
      className={cn("flex items-center gap-2", className)}
    >
      <legend className="sr-only">{label}</legend>
      <span
        aria-hidden="true"
        className="text-2xs font-semibold uppercase tracking-wide text-fg-muted"
      >
        {label}
      </span>
      <div
        className="inline-flex items-center rounded-control border-control border-border-subtle bg-surface-card p-0.5"
        id={`${groupId}-options`}
      >
        {THEME_DENSITIES.map((value) => {
          const selected = density === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              onClick={() => setDensity(value)}
              data-density-option={value}
              className={cn(
                "h-control-sm rounded-xs px-control-x text-xs font-semibold transition-colors duration-fast ease-standard",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus-offset",
                selected
                  ? "bg-surface-selected text-fg-default"
                  : "text-fg-muted hover:bg-surface-hover hover:text-fg-default",
              )}
            >
              {options[value]}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
