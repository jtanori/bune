import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));
vi.mock("@/providers/cart-provider", () => ({
  useCart: () => ({ addItem: vi.fn(), isUpdating: false }),
}));

import { ProductDetailClient } from "@/components/pdp/product-detail-client";
import { PdpBooking } from "@/components/pdp/pdp-booking";
import { PdpBuyBox } from "@/components/pdp/pdp-buy-box";
import { PdpDetails } from "@/components/pdp/pdp-details";
import { PdpMediaGallery } from "@/components/pdp/pdp-media-gallery";
import type { PdpCustomOption, PdpVariant } from "@/components/pdp/pdp-types";

const variant: PdpVariant = {
  id: "v1",
  name: "Medium",
  sku: "SKU-1",
  priceInCents: 1999,
  compareAtPriceInCents: 2499,
  currency: "USD",
  availableStock: 3,
};

const customOption: PdpCustomOption = {
  id: "o1",
  name: "Gift note",
  type: "text",
  required: true,
  values: [],
};

function render(element: React.ReactElement): string {
  return renderToStaticMarkup(element);
}

describe("PDP split regression contract (ISS-204)", () => {
  it("keeps the client controller below the surface budget and delegates all four regions", () => {
    const controller = readFileSync(
      join(process.cwd(), "src/components/pdp/product-detail-client.tsx"),
      "utf8",
    );
    expect(controller.split("\n").length).toBeLessThan(250);
    for (const component of ["PdpMediaGallery", "PdpBuyBox", "PdpDetails", "PdpBooking"]) {
      expect(controller).toContain(`<${component}`);
    }

    const html = render(
      <ProductDetailClient
        locale="en"
        product={{ id: "p1", title: "Hoodie", slug: "hoodie", description: "Warm" }}
        variants={[variant]}
        customOptions={[customOption]}
        mediaGallery={<span data-testid="server-gallery">Gallery</span>}
        bookingPicker={<span data-testid="server-booking">Booking</span>}
      />,
    );

    expect(html).toContain('data-surface="product-detail"');
    expect(html).toContain('data-surface="pdp-buy-box"');
    expect(html).toContain('data-surface="pdp-booking"');
    expect(html).toContain('data-testid="server-gallery"');
    expect(html).toContain('data-testid="server-booking"');
    expect(html).toContain('data-testid="add-to-cart-button"');
  });

  it("renders localized gallery semantics and stock state", () => {
    const html = render(
      <PdpMediaGallery
        title="Producto"
        availableStock={0}
        inStockLabel="Disponible"
        outOfStockLabel="Agotado"
        mediaLabel="Imágenes del producto"
      />,
    );
    expect(html).toContain('aria-label="Imágenes del producto"');
    expect(html).toContain("Agotado");
    expect(html).not.toContain("Disponible");
  });

  it("keeps sale, variant, customization, quantity, and stock behavior in the buy box", () => {
    const html = render(
      <PdpBuyBox
        locale="en"
        product={{ title: "Hoodie", slug: "hoodie", description: "Warm" }}
        variants={[variant]}
        selectedVariantId={variant.id}
        selectedVariant={variant}
        availableStock={0}
        quantity={1}
        onSelectVariant={vi.fn()}
        onQuantityChange={vi.fn()}
        customOptions={[customOption]}
        selections={{}}
        onSelectionChange={vi.fn()}
        isValidSelection={() => false}
        onSubmit={vi.fn()}
        isUpdating={false}
      />,
    );

    expect(html).toContain('data-testid="sale-badge"');
    expect(html).toContain('data-testid="compare-at-price"');
    expect(html).toContain('data-testid="product-custom-options"');
    expect(html).toContain("requiredOptionHint");
    expect(html).toMatch(/<button[^>]*data-testid="add-to-cart-button"[^>]*disabled/);
    expect(html).toContain('name="variantId" value="v1"');
    expect(html).toContain('name="quantity"');
  });

  it("renders specifications and supplemental details without commerce mutations", () => {
    const product = { description: "Warm", attributes: { Material: "Cotton" } };
    const specs = render(<PdpDetails product={product} region="specifications" />);
    expect(specs).toContain('data-testid="product-attributes"');
    expect(specs).toContain("Material");
    expect(specs).toContain("Cotton");

    const supplemental = render(<PdpDetails product={product} region="supplemental" />);
    expect(supplemental).toContain("trustFastShipping");
    expect(supplemental).toContain("trustSecurePayment");
    expect(supplemental).toContain("trustEasyReturns");
    expect(supplemental).not.toContain('data-testid="add-to-cart-button"');
  });

  it("omits the booking region when no server-rendered picker is applicable", () => {
    expect(render(<PdpBooking />)).toBe("");
    expect(render(<PdpBooking><p>Picker</p></PdpBooking>)).toContain('data-surface="pdp-booking"');
  });
});
