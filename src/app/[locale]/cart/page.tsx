import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { cartService } from "@/modules/cart/service";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeHiddenInput } from "@/components/ui/hidden-input";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/ui/money";
import { removeCartItemAction, updateCartItemAction } from "@/app/actions/commerce";
import { CartEmptyState } from "@/components/cart/cart-empty-state";

export const dynamic = "force-dynamic";

export default async function CartPage() {
  const t = await getTranslations("Cart");
  // `CartEmptyState` renders plain `next/link` hrefs (it takes explicit
  // destinations so the drawer can stay locale-agnostic), so the locale has to
  // be part of them here: `/cart` must not send an es-MX shopper to English.
  const locale = await getLocale();
  const cookieStore = await cookies();
  const sessionId = cookieStore.get("commerce_guest_session")?.value;

  const cart = sessionId
    ? await cartService.getCart(await cartService.getOrCreateGuestCart(sessionId))
    : null;
  const items = cart?.items ?? [];

  if (items.length === 0) {
    // State 3 — empty cart. The header stays (the page is still "Shopping Cart")
    // so the region is a complete page rather than a bare message, and the
    // summary/checkout CTA are gone: an empty basket has nothing to total.
    return (
      <div className="mx-auto max-w-2xl space-y-6 px-4 py-10">
        <h1 className="text-2xl font-bold tracking-heading sm:text-3xl">{t("title")}</h1>
        <CartEmptyState
          title={t("empty")}
          description={t("emptyHint")}
          continueShoppingLabel={t("continueShopping")}
          browseCatalogLabel={t("browseCatalog")}
          homeHref={`/${locale}`}
          catalogHref={`/${locale}/catalog`}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-2xl font-bold tracking-heading sm:text-3xl">{t("title")}</h1>

      <Card className="divide-y divide-border-subtle sm:p-6">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 break-words">
              <h2 className="font-semibold text-fg-default">{item.productTitle}</h2>
              <p className="text-xs text-fg-muted">
                {item.variantName} • SKU: {item.sku}
              </p>
              {/* Purchase-time customizations (ISS-115), resolved server-side */}
              {item.selectedOptions.length > 0 && (
                <div className="mt-1 space-y-0.5">
                  {item.selectedOptions.map((option) => (
                    <p key={option.optionId} className="text-xs text-fg-muted">
                      {option.optionName}: {option.text ?? option.valueLabel ?? ""}
                      {option.priceDeltaInCents > 0 && (
                        <span className="ml-1 font-semibold text-status-success-fg">
                          +
                          <Money
                            amountInCents={option.priceDeltaInCents}
                            currency={item.currency}
                            locale={locale}
                          />
                        </span>
                      )}
                    </p>
                  ))}
                </div>
              )}
              {/* F-S04: `totalPriceInCents` already includes per-unit option
                  deltas × quantity (ISS-115). Showing the unit price here made
                  the line disagree with the cart subtotal. */}
              <p className="mt-1 text-sm font-bold text-fg-default">
                <Money
                  amountInCents={item.totalPriceInCents}
                  currency={item.currency}
                  locale={locale}
                />
                {item.quantity > 1 && (
                  <span className="ml-1 text-xs font-normal text-fg-muted">× {item.quantity}</span>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:shrink-0">
              <form action={updateCartItemAction} className="flex flex-wrap items-center gap-2">
                <NativeHiddenInput name="itemId" value={item.id} />
                <Input
                  type="number"
                  name="quantity"
                  aria-label={`${t("update")}: ${item.productTitle}`}
                  min="1"
                  max={item.availableStock}
                  defaultValue={item.quantity}
                  className="w-16 px-2 text-center"
                />
                <Button type="submit" variant="link" size="sm" className="px-0 text-xs">
                  {t("update")}
                </Button>
              </form>
              <form action={removeCartItemAction}>
                <NativeHiddenInput name="itemId" value={item.id} />
                <Button
                  type="submit"
                  variant="link"
                  size="sm"
                  className="px-0 text-xs text-status-error-fg hover:text-status-error-fg"
                >
                  {t("remove")}
                </Button>
              </form>
            </div>
          </div>
        ))}
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-4 sm:p-6">
        <div>
          <span className="text-sm text-fg-muted">{t("subtotal")}:</span>
          <Money
            as="data"
            className="block text-2xl font-bold"
            amountInCents={cart?.subtotalInCents ?? 0}
            currency={cart?.currency}
            locale={locale}
          />
        </div>
        <Button asChild size="lg" className="w-full sm:w-auto">
          <Link href="/checkout">{t("checkout")}</Link>
        </Button>
      </Card>
    </div>
  );
}
