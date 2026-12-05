"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCart } from "@/providers/cart-provider";
import { formatMoney, isOnSale } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";
import type { SelectedOptionsInput } from "@/modules/catalog/types";

export interface PdpVariant {
  id: string;
  name: string;
  sku: string;
  priceInCents: number;
  /** Display-only "was" price (ISS-113); never feeds the cart or providers. */
  compareAtPriceInCents?: number | null;
  currency: string;
  availableStock: number;
}

/** Purchase-time customization definition (ISS-115), server-rendered. */
export interface PdpCustomOption {
  id: string;
  name: string;
  type: "select" | "text" | "checkbox";
  required: boolean;
  values: Array<{ id: string; value: string; priceDeltaInCents: number }>;
}

interface ProductDetailClientProps {
  locale: string;
  product: {
    id: string;
    title: string;
    slug: string;
    description: string;
    /** Public, filterable product specs (ISS-113), e.g. {"material": "Merino Wool"}. */
    attributes?: Record<string, string>;
  };
  variants: PdpVariant[];
  /** Purchase-time customizations (ISS-115); absent for most products. */
  customOptions?: PdpCustomOption[];
  /** Server-rendered <StoreSlot> for the gallery; keeps the stock badge client-side. */
  mediaGallery?: React.ReactNode;
  /** Server-rendered <StoreSlot> for booking products. */
  bookingPicker?: React.ReactNode;
}

export function ProductDetailClient({
  locale,
  product,
  variants,
  customOptions,
  mediaGallery,
  bookingPicker,
}: ProductDetailClientProps) {
  const t = useTranslations("pdp");
  const tCatalog = useTranslations("Catalog");
  const tNavigation = useTranslations("Navigation");
  const { addItem, isUpdating } = useCart();

  const [selectedVariantId, setSelectedVariantId] = useState<string>(variants[0]?.id ?? "");
  const [quantity, setQuantity] = useState<number>(1);
  const [openAccordion, setOpenAccordion] = useState<string>("desc");
  // Purchase-time customization selections (ISS-115): option id -> reference.
  // Only references/text are collected here; labels and price deltas come
  // from the server-rendered definitions and are re-resolved server-side.
  const [selections, setSelections] = useState<
    Record<string, { valueId?: string; text?: string }>
  >({});

  const selectedVariant = variants.find((v) => v.id === selectedVariantId) ?? variants[0];
  const availableStock = selectedVariant?.availableStock ?? 0;

  const setSelection = (
    optionId: string,
    selection: { valueId?: string; text?: string } | null
  ) => {
    setSelections((prev) => {
      const next = { ...prev };
      if (selection === null) {
        delete next[optionId];
      } else {
        next[optionId] = selection;
      }
      return next;
    });
  };

  const isValidSelection = (option: PdpCustomOption): boolean => {
    const selection = selections[option.id];
    if (!selection) return false;
    if (option.type === "text") {
      return typeof selection.text === "string" && selection.text.trim().length > 0;
    }
    return (
      typeof selection.valueId === "string" &&
      selection.valueId.length > 0 &&
      option.values.some((value) => value.id === selection.valueId)
    );
  };

  const missingRequiredOptions = (customOptions ?? []).filter(
    (option) => option.required && !isValidSelection(option)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVariant || availableStock <= 0) return;
    if (missingRequiredOptions.length > 0) return;

    // Build the server payload (references/text only) plus cosmetic display
    // summaries for the client-side cart drawer. The server re-validates and
    // re-prices everything from product_option_values.
    const selectedOptions: SelectedOptionsInput = {};
    const optionSummaries: Array<{
      name: string;
      label: string;
      priceDeltaInCents: number;
    }> = [];
    let optionsDeltaInCents = 0;

    for (const option of customOptions ?? []) {
      const selection = selections[option.id];
      if (!selection || !isValidSelection(option)) continue;

      if (option.type === "text" && selection.text) {
        const text = selection.text.trim();
        selectedOptions[option.id] = { text };
        optionSummaries.push({ name: option.name, label: text, priceDeltaInCents: 0 });
        continue;
      }

      const value = option.values.find((v) => v.id === selection.valueId);
      if (!value) continue;
      selectedOptions[option.id] = { valueId: value.id };
      optionSummaries.push({
        name: option.name,
        label: value.value,
        priceDeltaInCents: value.priceDeltaInCents,
      });
      optionsDeltaInCents += value.priceDeltaInCents;
    }

    await addItem({
      variantId: selectedVariant.id,
      title: product.title,
      variantName: selectedVariant.name,
      sku: selectedVariant.sku,
      unitPriceInCents: selectedVariant.priceInCents,
      quantity,
      selectedOptions,
      optionSummaries,
      optionsDeltaInCents,
    });
  };

  return (
    <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
      {/* Left Column: Media Gallery */}
      <div className="lg:col-span-7">
        <div className="relative flex aspect-4/3 w-full items-center justify-center overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100 text-6xl font-extrabold text-zinc-300">
          {mediaGallery ?? product.title.charAt(0)}
          <div className="absolute top-4 left-4">
            {availableStock > 0 ? (
              <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white shadow-xs">
                {tCatalog("inStock", { count: availableStock })}
              </span>
            ) : (
              <span className="rounded-full bg-red-600 px-3 py-1 text-xs font-semibold text-white shadow-xs">
                {tCatalog("outOfStock")}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Right Column: Variant Picker, Stepper & Add to Cart */}
      <div className="lg:col-span-5 flex flex-col justify-between">
        <div>
          <nav className="text-xs font-medium text-zinc-500 mb-3">
            <Link href={`/${locale}`} className="hover:text-zinc-900">
              {tNavigation("home")}
            </Link>
            <span className="mx-2">/</span>
            <Link href={`/${locale}/catalog`} className="hover:text-zinc-900">
              {tNavigation("catalog")}
            </Link>
            <span className="mx-2">/</span>
            <span className="text-zinc-900">{product.title}</span>
          </nav>

          <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900">{product.title}</h1>

          {selectedVariant && (
            <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <p className="text-2xl font-bold text-zinc-900">
                {formatMoney(selectedVariant.priceInCents, selectedVariant.currency as CurrencyCode, locale)}
              </p>
              {isOnSale(selectedVariant.priceInCents, selectedVariant.compareAtPriceInCents) && (
                <>
                  <span
                    data-testid="sale-badge"
                    className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-700"
                  >
                    {t("sale")}
                  </span>
                  {selectedVariant.compareAtPriceInCents != null && (
                    <p className="text-sm text-zinc-400 line-through" data-testid="compare-at-price">
                      {formatMoney(
                        selectedVariant.compareAtPriceInCents,
                        selectedVariant.currency as CurrencyCode,
                        locale
                      )}
                    </p>
                  )}
                </>
              )}
              <p className="text-xs font-mono text-zinc-500">
                {t("sku")}: {selectedVariant.sku}
              </p>
            </div>
          )}

          <p className="mt-4 text-sm leading-relaxed text-zinc-600">{product.description}</p>

          {/* ISS-113: public product specs (products.attributes) */}
          {product.attributes && Object.keys(product.attributes).length > 0 && (
            <section className="mt-8" data-testid="product-attributes">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-700">
                {t("specTitle")}
              </h2>
              <dl className="mt-3 grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
                {Object.entries(product.attributes).map(([key, value]) => (
                  <div
                    key={key}
                    className="flex items-baseline justify-between gap-4 border-b border-zinc-100 pb-1.5"
                  >
                    <dt className="text-xs font-medium text-zinc-500">{key}</dt>
                    <dd className="text-sm font-medium text-zinc-800">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <form onSubmit={handleSubmit} className="mt-8 space-y-6">
            <input type="hidden" name="variantId" value={selectedVariant?.id ?? ""} />

            {/* Variant Pills */}
            {variants.length > 0 && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700">
                  {t("selectVariant")}
                </label>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {variants.map((v) => {
                    const isSelected = v.id === selectedVariant?.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVariantId(v.id)}
                        className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                          isSelected
                            ? "border-zinc-900 bg-zinc-900 text-white"
                            : "border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400"
                        }`}
                      >
                        <span>{v.name}</span>
                        <span>{formatMoney(v.priceInCents, v.currency as CurrencyCode, locale)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quantity Stepper */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700">
                {t("quantity")}
              </label>
              <div className="mt-2 inline-flex items-center rounded-lg border border-zinc-300 bg-white">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="px-3.5 py-2 text-sm font-bold text-zinc-700 hover:bg-zinc-100"
                >
                  -
                </button>
                <input
                  type="number"
                  name="quantity"
                  min={1}
                  max={Math.max(1, availableStock)}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                  className="w-14 text-center text-sm font-semibold text-zinc-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(Math.max(1, availableStock), q + 1))}
                  className="px-3.5 py-2 text-sm font-bold text-zinc-700 hover:bg-zinc-100"
                >
                  +
                </button>
              </div>
            </div>

            {/* Purchase-time customizations (ISS-115) */}
            {customOptions && customOptions.length > 0 && (
              <section className="space-y-3" data-testid="product-custom-options">
                <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-700">
                  {t("customOptionsTitle")}
                </h2>
                {customOptions.map((option) => {
                  const firstValue = option.values[0];
                  return (
                    <div
                      key={option.id}
                      className="rounded-lg border border-zinc-200 bg-white p-3.5"
                    >
                      <span className="block text-xs font-semibold text-zinc-800">
                        {option.name}
                        {option.required && (
                          <span className="ml-1 text-rose-600" aria-hidden="true">
                            *
                          </span>
                        )}
                      </span>

                      {option.type === "text" && (
                        <input
                          type="text"
                          maxLength={200}
                          value={selections[option.id]?.text ?? ""}
                          onChange={(e) => setSelection(option.id, { text: e.target.value })}
                          placeholder={t("textPlaceholder")}
                          aria-label={option.name}
                          className="mt-2 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none"
                        />
                      )}

                      {option.type === "checkbox" && firstValue && (
                        <label className="mt-2 flex items-center gap-2 text-sm text-zinc-800">
                          <input
                            type="checkbox"
                            checked={selections[option.id]?.valueId === firstValue.id}
                            onChange={(e) =>
                              setSelection(
                                option.id,
                                e.target.checked ? { valueId: firstValue.id } : null
                              )
                            }
                            className="h-4 w-4 rounded border-zinc-300"
                          />
                          <span>
                            {firstValue.value}
                            {firstValue.priceDeltaInCents > 0 && (
                              <span className="ml-1 text-xs font-semibold text-emerald-700">
                                +{formatMoney(firstValue.priceDeltaInCents, selectedVariant?.currency as CurrencyCode, locale)}
                              </span>
                            )}
                          </span>
                        </label>
                      )}

                      {option.type === "select" && (
                        <select
                          value={selections[option.id]?.valueId ?? ""}
                          onChange={(e) =>
                            setSelection(
                              option.id,
                              e.target.value ? { valueId: e.target.value } : null
                            )
                          }
                          aria-label={option.name}
                          className="mt-2 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none"
                        >
                          <option value="">{t("choosePlaceholder")}</option>
                          {option.values.map((value) => (
                            <option key={value.id} value={value.id}>
                              {value.value}
                              {value.priceDeltaInCents > 0
                                ? ` (+${formatMoney(value.priceDeltaInCents, selectedVariant?.currency as CurrencyCode, locale)})`
                                : ""}
                            </option>
                          ))}
                        </select>
                      )}

                      {option.required && !isValidSelection(option) && (
                        <p className="mt-1.5 text-xs text-rose-600">
                          {t("requiredOptionHint")}
                        </p>
                      )}
                    </div>
                  );
                })}
              </section>
            )}

            {/* Add to Cart Submit Button */}
            <button
              type="submit"
              disabled={
                availableStock <= 0 || isUpdating || missingRequiredOptions.length > 0
              }
              data-testid="add-to-cart-button"
              className="w-full rounded-xl bg-zinc-900 px-6 py-4 text-sm font-bold text-white shadow-md transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-300"
            >
              {availableStock > 0 ? t("addToCart") : t("outOfStockButton")}
            </button>
            {availableStock > 0 && missingRequiredOptions.length > 0 && (
              <p className="text-xs text-rose-600" data-testid="missing-required-options">
                {t("missingRequiredOptions")}
              </p>
            )}
          </form>

          {bookingPicker}

          {/* Trust Callouts */}
          <div className="mt-6 grid grid-cols-3 gap-2 border-t border-b border-zinc-200 py-4 text-center text-xs text-zinc-600">
            <div>✓ {t("trustFastShipping")}</div>
            <div>✓ {t("trustSecurePayment")}</div>
            <div>✓ {t("trustEasyReturns")}</div>
          </div>

          {/* Collapsible Accordions */}
          <div className="mt-6 divide-y divide-zinc-200">
            {[
              { id: "desc", title: t("description"), body: product.description },
              { id: "spec", title: t("specTitle"), body: t("specBody") },
              { id: "ship", title: t("shippingTitle"), body: t("shippingBody") },
            ].map((section) => (
              <div key={section.id} className="py-3">
                <button
                  type="button"
                  onClick={() => setOpenAccordion(openAccordion === section.id ? "" : section.id)}
                  className="flex w-full items-center justify-between text-left text-sm font-bold text-zinc-900"
                >
                  <span>{section.title}</span>
                  <span>{openAccordion === section.id ? "−" : "+"}</span>
                </button>
                {openAccordion === section.id && (
                  <p className="mt-2 text-xs leading-relaxed text-zinc-600">{section.body}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
