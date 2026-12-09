import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearCommerceScreens, CommerceScreen, registerCommerceScreen } from "@/themes/screen-registry";
import type { CommerceScreenName, CommerceScreenPropsMap } from "@/themes/screen-contracts";
import { StorefrontTemplate } from "@/components/surfaces/storefront-template";
import { CheckoutTemplate } from "@/components/surfaces/checkout-template";
import { SurfaceStateBoundary } from "@/components/surfaces/surface-state";
import { ErrorTemplate } from "@/components/surfaces/error-template";
import { PdpMediaGallery } from "@/components/pdp/pdp-media-gallery";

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

  it("uses the caller's localized label for the PDP media landmark", () => {
    const html = renderToStaticMarkup(
      <PdpMediaGallery
        title="Producto"
        availableStock={1}
        inStockLabel="Disponible"
        outOfStockLabel="Agotado"
        mediaLabel="Imágenes del producto"
      />
    );
    expect(html).toContain('aria-label="Imágenes del producto"');
  });

  it("preserves an explicitly empty state region", () => {
    const html = renderToStaticMarkup(
      <SurfaceStateBoundary state="loading" stateContent={{ loading: null }}>
        <p>Fallback content</p>
      </SurfaceStateBoundary>
    );
    expect(html).toContain('data-surface-state="loading"');
    expect(html).not.toContain("Fallback content");
  });

  it("uses all checkout columns without a summary and keeps the split when one is supplied", () => {
    const noSummary = renderToStaticMarkup(<CheckoutTemplate checkoutForm={<p>Form</p>} />);
    expect(noSummary).toContain("lg:col-span-12");
    expect(noSummary).not.toContain("lg:col-span-8");

    const withSummary = renderToStaticMarkup(
      <CheckoutTemplate checkoutForm={<p>Form</p>} summary={<p>Summary</p>} />
    );
    expect(withSummary).toContain("lg:col-span-8");
    expect(withSummary).toContain("lg:col-span-4");
  });

  it("gives error and unauthorized surfaces caller-owned content without losing the state marker", () => {
    const error = renderToStaticMarkup(<ErrorTemplate title="Unavailable">Try again</ErrorTemplate>);
    expect(error).toContain('data-surface-state="error"');
    expect(error).toContain('role="region"');
    expect(error).toContain("aria-labelledby=");
    const labelledBy = error.match(/aria-labelledby="([^"]+)"/)?.[1];
    expect(labelledBy).toBeTruthy();
    expect(error).toContain(`<h1 id="${labelledBy}"`);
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

  it("passes route-authored content to a screen override as children", () => {
    registerCommerceScreen("AboutScreen", ({ children }) => (
      <aside data-testid="theme-screen">{children}</aside>
    ));
    const html = renderToStaticMarkup(
      <CommerceScreen
        name="AboutScreen"
        props={SCREEN_PROPS.AboutScreen}
        fallback={<p data-testid="route-body">About body</p>}
      />
    );
    expect(html).toContain('data-testid="theme-screen"');
    expect(html).toContain('data-testid="route-body"');
  });

  it("preserves an explicitly null children value for an override", () => {
    registerCommerceScreen("AboutScreen", ({ children }) => (
      <aside data-testid="theme-screen">{children === null ? "explicit null" : "fallback"}</aside>
    ));
    const html = renderToStaticMarkup(
      <CommerceScreen
        name="AboutScreen"
        props={{ ...SCREEN_PROPS.AboutScreen, children: null }}
        fallback={<p>route body</p>}
      />
    );
    expect(html).toContain("explicit null");
    expect(html).not.toContain("fallback");
  });

  it("forwards selected surface state and state content to the default", () => {
    const html = renderToStaticMarkup(
      <CommerceScreen
        name="CatalogScreen"
        props={SCREEN_PROPS.CatalogScreen}
        fallback={<p>Products</p>}
        state="empty"
        stateContent={{ empty: <p>No products yet</p> }}
      />
    );
    expect(html).toContain('data-surface-state="empty"');
    expect(html).toContain("No products yet");
    expect(html).not.toContain(">Products<");
  });
});
