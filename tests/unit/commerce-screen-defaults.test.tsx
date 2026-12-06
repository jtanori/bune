import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearCommerceScreens, CommerceScreen, registerCommerceScreen } from "@/themes/screen-registry";
import type { CommerceScreenName, CommerceScreenPropsMap } from "@/themes/screen-contracts";
import { StorefrontTemplate } from "@/components/surfaces/storefront-template";
import { ErrorTemplate } from "@/components/surfaces/error-template";

const SCREEN_PROPS: { [K in CommerceScreenName]: CommerceScreenPropsMap[K] } = {
  LandingScreen: { locale: "en" },
  CatalogScreen: { locale: "en", products: [], totalCount: 0 },
  ProductDetailScreen: {
    locale: "en",
    product: { id: "p1", slug: "item", title: "Item", description: "Description", priceInCents: 100, currency: "USD" },
  },
  CheckoutScreen: { locale: "en", items: [], subtotalInCents: 0, currency: "USD" },
  OrderConfirmationScreen: { locale: "en", orderNumber: "order-1", totalInCents: 0, currency: "USD", status: "paid", items: [] },
  AboutScreen: { locale: "en", title: "About" },
  ContactScreen: { locale: "en", title: "Contact" },
  FaqScreen: { locale: "en", title: "FAQ" },
  TermsScreen: { locale: "en", title: "Terms" },
  PrivacyScreen: { locale: "en", title: "Privacy" },
};

const EXPECTED_SURFACE: Record<CommerceScreenName, string> = {
  LandingScreen: "storefront",
  CatalogScreen: "storefront",
  ProductDetailScreen: "storefront",
  CheckoutScreen: "checkout",
  OrderConfirmationScreen: "storefront",
  AboutScreen: "storefront",
  ContactScreen: "storefront",
  FaqScreen: "storefront",
  TermsScreen: "legal",
  PrivacyScreen: "legal",
};

const screenNames = Object.keys(SCREEN_PROPS) as CommerceScreenName[];

describe("default commerce screen surfaces", () => {
  beforeEach(clearCommerceScreens);
  afterEach(clearCommerceScreens);

  it.each(screenNames)("provides the %s default surface without changing route content", (name) => {
    const html = renderToStaticMarkup(
      <CommerceScreen name={name} props={SCREEN_PROPS[name]} fallback={<p>route content</p>} />
    );
    expect(html).toContain(`data-surface="${EXPECTED_SURFACE[name]}"`);
    expect(html).toContain("route content");
  });

  it("renders explicit loading content and exposes a busy state", () => {
    const html = renderToStaticMarkup(
      <StorefrontTemplate state="loading" stateContent={{ loading: <p>Loading products</p> }}>
        <p>Products</p>
      </StorefrontTemplate>
    );
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Loading products");
    expect(html).not.toContain(">Products<");
  });

  it("gives error and unauthorized surfaces caller-owned content without losing the state marker", () => {
    const error = renderToStaticMarkup(<ErrorTemplate title="Unavailable">Try again</ErrorTemplate>);
    expect(error).toContain('data-surface-state="error"');
    expect(error).toContain("Unavailable");
    const unauthorized = renderToStaticMarkup(
      <StorefrontTemplate state="unauthorized" stateContent={{ unauthorized: <p>Sign in to continue</p> }}>
        <p>Private content</p>
      </StorefrontTemplate>
    );
    expect(unauthorized).toContain('data-surface-state="unauthorized"');
    expect(unauthorized).toContain("Sign in to continue");
    expect(unauthorized).not.toContain("Private content");
  });

  it("keeps a registered screen pack override ahead of the built-in default", () => {
    registerCommerceScreen("AboutScreen", () => <aside data-testid="theme-screen">Theme screen</aside>);
    const html = renderToStaticMarkup(
      <CommerceScreen name="AboutScreen" props={SCREEN_PROPS.AboutScreen} fallback={<p>route content</p>} />
    );
    expect(html).toContain("Theme screen");
    expect(html).not.toContain('data-surface="storefront"');
  });
});
