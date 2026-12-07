import React, { type FormEventHandler, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { formatMoney, isOnSale } from "@/modules/pricing/calculator";
import type { CurrencyCode } from "@/modules/pricing/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PdpCustomOption, PdpVariant } from "./pdp-types";

export interface PdpBuyBoxProps {
  locale: string;
  product: { title: string; slug: string; description: string };
  variants: readonly PdpVariant[];
  selectedVariantId: string;
  selectedVariant?: PdpVariant;
  availableStock: number;
  quantity: number;
  onSelectVariant: (variantId: string) => void;
  onQuantityChange: (quantity: number) => void;
  customOptions?: readonly PdpCustomOption[];
  selections: Record<string, { valueId?: string; text?: string }>;
  onSelectionChange: (optionId: string, selection: { valueId?: string; text?: string } | null) => void;
  isValidSelection: (option: PdpCustomOption) => boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  isUpdating: boolean;
  specifications?: ReactNode;
  booking?: ReactNode;
  details?: ReactNode;
}

/** Product identity, variant/customization controls, and add-to-cart action. */
export function PdpBuyBox({
  locale,
  product,
  variants,
  selectedVariantId,
  selectedVariant,
  availableStock,
  quantity,
  onSelectVariant,
  onQuantityChange,
  customOptions,
  selections,
  onSelectionChange,
  isValidSelection,
  onSubmit,
  isUpdating,
  specifications,
  booking,
  details,
}: PdpBuyBoxProps) {
  const t = useTranslations("pdp");
  const tNavigation = useTranslations("Navigation");
  const missingRequiredOptions = (customOptions ?? []).filter((option) => option.required && !isValidSelection(option));

  return (
    <section className="flex flex-col justify-between lg:col-span-5" data-surface="pdp-buy-box">
      <div>
        <nav aria-label={tNavigation("breadcrumb")} className="mb-3 text-xs font-medium text-fg-muted">
          <Link href={`/${locale}`} className="hover:text-fg-default">{tNavigation("home")}</Link>
          <span className="mx-2" aria-hidden="true">/</span>
          <Link href={`/${locale}/catalog`} className="hover:text-fg-default">{tNavigation("catalog")}</Link>
          <span className="mx-2" aria-hidden="true">/</span>
          <span className="text-fg-default" aria-current="page">{product.title}</span>
        </nav>

        <h1 className="font-display text-3xl font-bold tracking-heading text-fg-default">{product.title}</h1>

        {selectedVariant ? (
          <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <p className="text-2xl font-bold text-fg-default">
              {formatMoney(selectedVariant.priceInCents, selectedVariant.currency as CurrencyCode, locale)}
            </p>
            {isOnSale(selectedVariant.priceInCents, selectedVariant.compareAtPriceInCents) ? (
              <>
                <span data-testid="sale-badge" className="inline-flex items-center rounded-pill bg-status-error-bg px-2 py-0.5 text-2xs font-bold uppercase tracking-wide text-status-error">
                  {t("sale")}
                </span>
                {selectedVariant.compareAtPriceInCents != null ? (
                  <p className="text-sm text-fg-subtle line-through" data-testid="compare-at-price">
                    {formatMoney(selectedVariant.compareAtPriceInCents, selectedVariant.currency as CurrencyCode, locale)}
                  </p>
                ) : null}
              </>
            ) : null}
            <p className="font-mono text-xs text-fg-muted">{t("sku")}: {selectedVariant.sku}</p>
          </div>
        ) : null}

        <p className="mt-4 text-sm leading-relaxed text-fg-muted">{product.description}</p>
        {specifications}

        <form onSubmit={onSubmit} className="mt-8 space-y-6">
          <input type="hidden" name="variantId" value={selectedVariant?.id ?? ""} />

          {variants.length > 0 ? (
            <fieldset>
              <legend className="text-xs font-bold uppercase tracking-wider text-fg-default">{t("selectVariant")}</legend>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {variants.map((variant) => {
                  const selected = variant.id === selectedVariantId;
                  return (
                    <Button
                      key={variant.id}
                      type="button"
                      variant={selected ? "primary" : "outline"}
                      size="sm"
                      aria-pressed={selected}
                      onClick={() => onSelectVariant(variant.id)}
                      className="h-auto justify-between whitespace-normal py-2.5 text-left text-xs"
                    >
                      <span>{variant.name}</span>
                      <span>{formatMoney(variant.priceInCents, variant.currency as CurrencyCode, locale)}</span>
                    </Button>
                  );
                })}
              </div>
            </fieldset>
          ) : null}

          <div>
            <label htmlFor="pdp-quantity" className="text-xs font-bold uppercase tracking-wider text-fg-default">{t("quantity")}</label>
            <div className="mt-2 inline-flex items-center rounded-control border border-border-default bg-surface-card">
              <Button type="button" variant="ghost" size="sm" aria-label={t("decreaseQuantity")} onClick={() => onQuantityChange(Math.max(1, quantity - 1))}>−</Button>
              <Input
                id="pdp-quantity"
                type="number"
                name="quantity"
                min={1}
                max={Math.max(1, availableStock)}
                value={quantity}
                onChange={(event) => onQuantityChange(Math.max(1, Number(event.target.value) || 1))}
                className="w-16 text-center"
                aria-label={t("quantity")}
              />
              <Button type="button" variant="ghost" size="sm" aria-label={t("increaseQuantity")} onClick={() => onQuantityChange(Math.min(Math.max(1, availableStock), quantity + 1))}>+</Button>
            </div>
          </div>

          {customOptions && customOptions.length > 0 ? (
            <section className="space-y-3" data-testid="product-custom-options">
              <h2 className="text-xs font-bold uppercase tracking-wider text-fg-default">{t("customOptionsTitle")}</h2>
              {customOptions.map((option) => {
                const firstValue = option.values[0];
                return (
                  <div key={option.id} className="rounded-card border border-border-subtle bg-surface-card p-card">
                    <label htmlFor={`pdp-option-${option.id}`} className="block text-xs font-semibold text-fg-default">
                      {option.name}{option.required ? <span className="ms-1 text-status-error" aria-hidden="true">*</span> : null}
                    </label>
                    {option.type === "text" ? (
                      <Input
                        id={`pdp-option-${option.id}`}
                        name={`customOptions[${option.id}]`}
                        type="text"
                        maxLength={200}
                        value={selections[option.id]?.text ?? ""}
                        onChange={(event) => onSelectionChange(option.id, { text: event.target.value })}
                        placeholder={t("textPlaceholder")}
                        className="mt-2 w-full text-base sm:text-sm"
                      />
                    ) : null}
                    {option.type === "checkbox" && firstValue ? (
                      <label className="mt-2 flex items-center gap-2 text-sm text-fg-default">
                        <input
                          id={`pdp-option-${option.id}`}
                          name={`customOptions[${option.id}]`}
                          type="checkbox"
                          checked={selections[option.id]?.valueId === firstValue.id}
                          onChange={(event) => onSelectionChange(option.id, event.target.checked ? { valueId: firstValue.id } : null)}
                          className="size-4 rounded-xs border-border-default accent-brand-primary"
                        />
                        <span>
                          {firstValue.value}
                          {firstValue.priceDeltaInCents > 0 ? (
                            <span className="ms-1 text-xs font-semibold text-status-success">
                              +{formatMoney(firstValue.priceDeltaInCents, selectedVariant?.currency as CurrencyCode, locale)}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    ) : null}
                    {option.type === "select" ? (
                      <select
                        id={`pdp-option-${option.id}`}
                        name={`customOptions[${option.id}]`}
                        value={selections[option.id]?.valueId ?? ""}
                        onChange={(event) => onSelectionChange(option.id, event.target.value ? { valueId: event.target.value } : null)}
                        className="mt-2 h-control-md w-full rounded-control border border-border-default bg-surface-card px-control text-base text-fg-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:text-sm"
                      >
                        <option value="">{t("choosePlaceholder")}</option>
                        {option.values.map((value) => (
                          <option key={value.id} value={value.id}>
                            {value.value}{value.priceDeltaInCents > 0 ? ` (+${formatMoney(value.priceDeltaInCents, selectedVariant?.currency as CurrencyCode, locale)})` : ""}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    {option.required && !isValidSelection(option) ? (
                      <p className="mt-1.5 text-xs text-status-error">{t("requiredOptionHint")}</p>
                    ) : null}
                  </div>
                );
              })}
            </section>
          ) : null}

          <Button
            type="submit"
            disabled={availableStock <= 0 || isUpdating || missingRequiredOptions.length > 0}
            loading={isUpdating}
            data-testid="add-to-cart-button"
            className="w-full"
          >
            {availableStock > 0 ? t("addToCart") : t("outOfStockButton")}
          </Button>
          {availableStock > 0 && missingRequiredOptions.length > 0 ? (
            <p className="text-xs text-status-error" data-testid="missing-required-options">{t("missingRequiredOptions")}</p>
          ) : null}
        </form>
        {booking}
        {details}
      </div>
    </section>
  );
}
