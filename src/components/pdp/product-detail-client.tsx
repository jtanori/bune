"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { useCart } from "@/providers/cart-provider";
import type { SelectedOptionsInput } from "@/modules/catalog/types";
import { PdpBooking } from "./pdp-booking";
import { PdpBuyBox } from "./pdp-buy-box";
import { PdpDetails } from "./pdp-details";
import { PdpMediaGallery } from "./pdp-media-gallery";
import type { PdpCustomOption, PdpVariant } from "./pdp-types";

export type { PdpCustomOption, PdpVariant } from "./pdp-types";

interface ProductDetailClientProps {
  locale: string;
  product: {
    id: string;
    title: string;
    slug: string;
    description: string;
    /** Public, filterable product specs. */
    attributes?: Record<string, string>;
  };
  variants: PdpVariant[];
  customOptions?: PdpCustomOption[];
  /** Server-rendered theme slot; keeps the stock badge in the client surface. */
  mediaGallery?: React.ReactNode;
  /** Server-rendered booking slot. */
  bookingPicker?: React.ReactNode;
}

/**
 * Product-page controller. It owns variant/custom-option client state and cart
 * submission; the media, buy box, facts, and booking regions are separate
 * presentation components.
 */
export function ProductDetailClient({
  locale,
  product,
  variants,
  customOptions,
  mediaGallery,
  bookingPicker,
}: ProductDetailClientProps) {
  const tCatalog = useTranslations("Catalog");
  const { addItem, isUpdating } = useCart();
  const [selectedVariantId, setSelectedVariantId] = useState<string>(variants[0]?.id ?? "");
  const [quantity, setQuantity] = useState(1);
  const [selections, setSelections] = useState<Record<string, { valueId?: string; text?: string }>>({});

  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId) ?? variants[0];
  const availableStock = selectedVariant?.availableStock ?? 0;

  const setSelection = (optionId: string, selection: { valueId?: string; text?: string } | null) => {
    setSelections((previous) => {
      const next = { ...previous };
      if (selection === null) delete next[optionId];
      else next[optionId] = selection;
      return next;
    });
  };

  const isValidSelection = (option: PdpCustomOption): boolean => {
    const selection = selections[option.id];
    if (!selection) return false;
    if (option.type === "text") return typeof selection.text === "string" && selection.text.trim().length > 0;
    return typeof selection.valueId === "string" &&
      selection.valueId.length > 0 &&
      option.values.some((value) => value.id === selection.valueId);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedVariant || availableStock <= 0) return;
    if ((customOptions ?? []).some((option) => option.required && !isValidSelection(option))) return;

    // Submit only option references or text. The server revalidates and reprices
    // every option against product_option_values.
    const selectedOptions: SelectedOptionsInput = {};
    const optionSummaries: Array<{ name: string; label: string; priceDeltaInCents: number }> = [];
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
      const value = option.values.find((candidate) => candidate.id === selection.valueId);
      if (!value) continue;
      selectedOptions[option.id] = { valueId: value.id };
      optionSummaries.push({ name: option.name, label: value.value, priceDeltaInCents: value.priceDeltaInCents });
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
    <div className="grid grid-cols-1 gap-12 lg:grid-cols-12" data-surface="product-detail">
      <PdpMediaGallery
        title={product.title}
        availableStock={availableStock}
        inStockLabel={tCatalog("inStock", { count: availableStock })}
        outOfStockLabel={tCatalog("outOfStock")}
        mediaLabel={tCatalog("mediaGalleryLabel")}
      >
        {mediaGallery}
      </PdpMediaGallery>
      <PdpBuyBox
        locale={locale}
        product={product}
        variants={variants}
        selectedVariantId={selectedVariant?.id ?? selectedVariantId}
        selectedVariant={selectedVariant}
        availableStock={availableStock}
        quantity={quantity}
        onSelectVariant={setSelectedVariantId}
        onQuantityChange={setQuantity}
        customOptions={customOptions}
        selections={selections}
        onSelectionChange={setSelection}
        isValidSelection={isValidSelection}
        onSubmit={handleSubmit}
        isUpdating={isUpdating}
        specifications={<PdpDetails product={product} region="specifications" />}
        booking={<PdpBooking>{bookingPicker}</PdpBooking>}
        details={<PdpDetails product={product} region="supplemental" />}
      />
    </div>
  );
}
