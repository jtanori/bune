/**
 * Money formatting — a pure, dependency-free helper.
 *
 * `Money` is an atom (`src/components/ui/money.tsx`) and atoms must not import
 * `@/modules/*` (DESIGN-SYSTEM_SPEC.md §2 rule 2), while §4.8 requires a single
 * formatter for integer minor units. The formatter therefore lives here and
 * `@/modules/pricing/calculator` re-exports it, so every call site shares one
 * implementation and no value is ever formatted with floats or `toFixed`.
 */

/**
 * Formats integer minor units to a localized currency string.
 *
 * Invalid/unknown locale and currency inputs degrade to `en-US`/`USD` instead of
 * throwing, matching the previous `formatMoney` contract in the pricing module.
 */
export function formatMoney(amountInCents: number, currency = "USD", locale = "en-US"): string {
  const safeAmount = Number.isFinite(amountInCents) ? amountInCents : 0;
  const amount = safeAmount / 100;
  const safeLocale = typeof locale === "string" && locale.trim() ? locale.trim() : "en-US";
  const safeCurrency =
    typeof currency === "string" && /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : "USD";
  try {
    return new Intl.NumberFormat(safeLocale, {
      style: "currency",
      currency: safeCurrency,
    }).format(amount);
  } catch {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
  }
}
