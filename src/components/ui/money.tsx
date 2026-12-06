import * as React from "react";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";

/**
 * Money — an integer-minor-unit amount, formatted for the active locale.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2 (`Money`: formatted integer
 * minor units; locale + currency) and §4.8 ("never floats or ad-hoc `toFixed`").
 * Formatting is delegated to `formatMoney` in `@/lib/money`, the single formatter
 * shared with `@/modules/pricing/calculator`; atoms may not import `@/modules/*`
 * (§2 rule 2), which is why the helper lives in `lib`.
 *
 * The rendered string is exposed through `<data value="…">` so a test can assert
 * the exact localized output without depending on whitespace or wrapping nodes.
 */
export interface MoneyProps extends Omit<React.HTMLAttributes<HTMLElement>, "children"> {
  /** Amount in integer minor units (cents). Never a float major-unit value. */
  amountInCents: number;
  currency?: string;
  locale?: string;
  /** Element to render; defaults to a `<span>` inside surrounding copy. */
  as?: "span" | "data";
}

export function Money({
  amountInCents,
  currency = "USD",
  locale = "en-US",
  as: Element = "span",
  className,
  ...rest
}: MoneyProps) {
  const formatted = formatMoney(amountInCents, currency, locale);

  if (Element === "data") {
    return (
      <data
        {...rest}
        value={String(amountInCents)}
        data-slot="money"
        data-currency={currency}
        data-locale={locale}
        className={cn("tabular-nums", className)}
      >
        {formatted}
      </data>
    );
  }

  return (
    <span
      {...rest}
      data-slot="money"
      data-currency={currency}
      data-locale={locale}
      className={cn("tabular-nums", className)}
    >
      {formatted}
    </span>
  );
}
