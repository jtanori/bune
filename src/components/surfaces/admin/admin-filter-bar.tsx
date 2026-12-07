import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { controlFrame, controlSize, focusRing } from "@/components/ui/control-styles";

/**
 * AdminFilterBar — the list toolbar: search, filters, active chips, reset.
 *
 * Contract: DESIGN-SYSTEM-SPEC.md §5.6 (`AdminFilterBar`: search, filters,
 * active-filter chips, reset) and ISS-203 AC-02.
 *
 * The bar is a plain `GET` form, exactly like the pages it replaces: the route
 * receives the query string, filters server-side, and decides which chips are
 * active. Nothing here reads `searchParams`, so authorization and data
 * selection stay in the route.
 *
 * Density: every control is `size="sm"`, whose height comes from
 * `--control-height-sm`; compact density shrinks that token, not this markup.
 *
 * New copy (submit/reset/chip labels) is supplied by the route so the surface
 * performs no i18n lookup.
 */

export type AdminFilterControl =
  | {
      kind: "search";
      name: string;
      label: string;
      placeholder?: string;
      defaultValue?: string;
      /** Layout hint for the control wrapper (token utilities only). */
      className?: string;
    }
  | {
      kind: "text";
      name: string;
      label: string;
      placeholder?: string;
      defaultValue?: string;
      className?: string;
    }
  | {
      kind: "date";
      name: string;
      label: string;
      defaultValue?: string;
      className?: string;
    }
  | {
      kind: "select";
      name: string;
      label: string;
      /** The first option is usually the "all" reset value (`""`). */
      options: readonly { value: string; label: string }[];
      defaultValue?: string;
      className?: string;
    };

export interface AdminFilterChip {
  /** Visible chip text, e.g. `Status: paid`. */
  label: string;
  /** Link that drops just this filter. */
  clearHref: string;
  /** Accessible name for the clear control (route-supplied copy). */
  clearLabel: string;
}

export interface AdminFilterBarProps {
  controls: readonly AdminFilterControl[];
  /** Preserved query values (e.g. the active tab). */
  hiddenFields?: Readonly<Record<string, string>>;
  submitLabel: string;
  resetLabel?: string;
  /** Link to the unfiltered list; renders the reset control when present. */
  resetHref?: string;
  activeFilters?: readonly AdminFilterChip[];
  className?: string;
  "data-testid"?: string;
}

/**
 * Native date input wearing the shared control frame.
 *
 * `Input`'s public `type` union is text-family only (ISS-201); a date picker is
 * a different native control and does not need a new atom, so this private
 * element reuses the same token utilities through `control-styles` instead of
 * duplicating their values.
 */
const DateField = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function DateField({ className, ...rest }, ref) {
    return (
      <input
        {...rest}
        ref={ref}
        type="date"
        className={cn(controlFrame, controlSize.sm, focusRing, className)}
      />
    );
  },
);

function Control({ control }: { control: AdminFilterControl }) {
  if (control.kind === "search") {
    return (
      <Field label={control.label} className={cn("w-full sm:w-64", control.className)}>
        <Input
          type="search"
          name={control.name}
          size="sm"
          placeholder={control.placeholder}
          defaultValue={control.defaultValue}
        />
      </Field>
    );
  }

  if (control.kind === "text") {
    return (
      <Field label={control.label} className={cn("w-full sm:w-48", control.className)}>
        <Input
          type="text"
          name={control.name}
          size="sm"
          placeholder={control.placeholder}
          defaultValue={control.defaultValue}
        />
      </Field>
    );
  }

  if (control.kind === "date") {
    return (
      <Field label={control.label} className={cn("w-full sm:w-auto", control.className)}>
        {/* Same uncontrolled-input reason as the select below: key it by the
            applied value so a navigation that changes the filter remounts it. */}
        <DateField
          key={`${control.name}:${control.defaultValue ?? ""}`}
          name={control.name}
          defaultValue={control.defaultValue}
        />
      </Field>
    );
  }

  return (
    <Field label={control.label} className={cn("w-full sm:w-auto", control.className)}>
      {/*
        Keyed by the applied value on purpose. A `<select defaultValue>` is
        uncontrolled: React sets it on mount and never again, so when the route
        changes the filter by navigation (the reset link clears `?status=`) the
        browser keeps the old selection. The bar then shows a filter that is not
        applied, and pressing Filter silently reapplies it. Keying by the value
        remounts the select when — and only when — the applied value changes.
      */}
      <Select
        key={`${control.name}:${control.defaultValue ?? ""}`}
        name={control.name}
        size="sm"
        defaultValue={control.defaultValue ?? ""}
        options={[...control.options]}
      />
    </Field>
  );
}

export function AdminFilterBar({
  controls,
  hiddenFields,
  submitLabel,
  resetLabel,
  resetHref,
  activeFilters = [],
  className,
  "data-testid": testId,
}: AdminFilterBarProps) {
  return (
    <section
      data-slot="admin-filter-bar"
      className={cn("flex flex-col gap-3", className)}
      data-testid={testId}
    >
      <form method="GET" className="flex flex-wrap items-end gap-inline">
        {hiddenFields
          ? Object.entries(hiddenFields).map(([name, value]) =>
              value ? <input key={name} type="hidden" name={name} value={value} /> : null,
            )
          : null}
        {controls.map((control) => (
          <Control key={`${control.kind}-${control.name}`} control={control} />
        ))}
        <Button type="submit" size="sm" variant="primary">
          {submitLabel}
        </Button>
        {resetLabel && resetHref ? (
          <Button asChild size="sm" variant="ghost">
            <Link href={resetHref}>{resetLabel}</Link>
          </Button>
        ) : null}
      </form>

      {activeFilters.length > 0 ? (
        <ul
          data-slot="admin-filter-chips"
          aria-label={resetLabel}
          className="flex flex-wrap items-center gap-2"
        >
          {activeFilters.map((chip) => (
            <li key={`${chip.label}-${chip.clearHref}`}>
              <Badge tone="neutral" size="sm" className="gap-1 pr-1">
                <span>{chip.label}</span>
                <Link
                  href={chip.clearHref}
                  aria-label={chip.clearLabel}
                  className="rounded-xs px-1 text-fg-muted hover:text-fg-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <span aria-hidden="true">×</span>
                </Link>
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
