import React from "react";
import { describe, expect, it } from "vitest";
import {
  toCatalogScreenProps,
  toCheckoutScreenProps,
  toInstitutionalScreenProps,
  toLandingScreenProps,
  toOrderConfirmationScreenProps,
  toProductDetailScreenProps,
} from "@/themes/screen-props";

describe("Unit: CommerceScreen prop builders", () => {
  it("maps landing products without leaking variant/stock fields", () => {
    const props = toLandingScreenProps({
      locale: "en",
      heroBadge: "New",
      featuredProducts: [
        { id: "p1", slug: "p1", title: "Hoodie", priceInCents: 1999, currency: "USD" },
      ],
      categories: [{ id: "c1", slug: "apparel", name: "Apparel" }],
    });

    expect(props.locale).toBe("en");
    expect(props.heroBadge).toBe("New");
    expect(props.featuredProducts).toEqual([
      { id: "p1", slug: "p1", title: "Hoodie", priceInCents: 1999, currency: "USD" },
    ]);
    expect(props.categories).toHaveLength(1);
  });

  it("defaults catalog totalCount to the product count", () => {
    const props = toCatalogScreenProps({
      locale: "es-MX",
      products: [{ id: "p1", slug: "p1", title: "Taza", priceInCents: 500, currency: "MXN" }],
      searchQuery: "taza",
    });

    expect(props.totalCount).toBe(1);
    expect(props.products[0]?.thumbnailUrl).toBeNull();
    expect(props.searchQuery).toBe("taza");
  });

  it("maps PDP variants and images", () => {
    const props = toProductDetailScreenProps({
      locale: "en",
      product: {
        id: "p1",
        slug: "p1",
        title: "Hoodie",
        description: "Warm",
        priceInCents: 1999,
        currency: "USD",
        productType: "physical",
      },
      variants: [{ id: "v1", sku: "SKU-1", title: "M", priceInCents: 1999, stockQuantity: 3 }],
      images: [{ url: "/a.jpg", altText: "front" }],
    });

    expect(props.product.productType).toBe("physical");
    expect(props.product.variants?.[0]?.stockQuantity).toBe(3);
    expect(props.product.images?.[0]?.altText).toBe("front");
  });

  it("maps checkout, confirmation and institutional props", () => {
    const checkout = toCheckoutScreenProps({
      locale: "en",
      items: [{ variantId: "v1", title: "Hoodie", quantity: 2, priceInCents: 1999 }],
      subtotalInCents: 3998,
      currency: "USD",
    });
    expect(checkout.items[0]?.quantity).toBe(2);

    const confirmation = toOrderConfirmationScreenProps({
      locale: "en",
      orderNumber: "ORD-1",
      totalInCents: 4498,
      currency: "USD",
      status: "pending_payment",
      items: [{ title: "Hoodie", quantity: 2, unitPriceInCents: 1999 }],
      deliverables: [
        { id: "d1", title: "Guide", contentType: "pdf", isFallback: true },
      ],
    });
    expect(confirmation.status).toBe("pending_payment");
    expect(confirmation.deliverables).toEqual([
      { id: "d1", title: "Guide", contentType: "pdf", isFallback: true },
    ]);

    const body = React.createElement("p", null, "About body");
    const institutional = toInstitutionalScreenProps({
      locale: "en",
      title: "About",
      children: body,
    });
    expect(institutional.title).toBe("About");
    expect(institutional.contentHtml).toBeUndefined();
    expect(institutional.children).toBe(body);
  });
});
