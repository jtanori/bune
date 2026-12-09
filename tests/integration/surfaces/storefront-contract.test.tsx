import React from "react";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  clearCommerceScreens,
  CommerceScreen,
  registerCommerceScreen,
} from "@/themes/screen-registry";
import { clearSlotOverrides, StoreSlot, registerSlotOverride } from "@/themes/slot-registry";
import type { CommerceScreenName, CommerceScreenPropsMap } from "@/themes/screen-contracts";
import { AuthTemplate } from "@/components/surfaces/auth-template";
import { CheckoutTemplate } from "@/components/surfaces/checkout-template";
import { ErrorTemplate } from "@/components/surfaces/error-template";
import { LegalTemplate } from "@/components/surfaces/legal-template";
import { StorefrontTemplate } from "@/components/surfaces/storefront-template";
import type { SurfaceState } from "@/components/surfaces/surface-state";

const SCREEN_PROPS: { [K in CommerceScreenName]: CommerceScreenPropsMap[K] } = {
  LandingScreen: { locale: "en" },
  CatalogScreen: { locale: "en", products: [], totalCount: 0 },
  ProductDetailScreen: {
    locale: "en",
    product: {
      id: "p1",
      slug: "item",
      title: "Item",
      description: "Description",
      priceInCents: 100,
      currency: "USD",
    },
  },
  CheckoutScreen: { locale: "en", items: [], subtotalInCents: 0, currency: "USD" },
  OrderConfirmationScreen: {
    locale: "en",
    orderNumber: "ORD-1",
    totalInCents: 100,
    currency: "USD",
    status: "paid",
    items: [],
    deliverables: [{ id: "d1", title: "Guide", contentType: "pdf", isFallback: false }],
  },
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
const states: SurfaceState[] = ["ready", "loading", "empty", "error", "unauthorized"];

function render(element: React.ReactElement): string {
  return renderToStaticMarkup(element);
}

describe("storefront surface contracts (ISS-204)", () => {
  beforeEach(() => {
    clearCommerceScreens();
    clearSlotOverrides();
  });
  afterEach(() => {
    clearCommerceScreens();
    clearSlotOverrides();
  });

  it.each(screenNames)("renders the %s default from fixture props", (name) => {
    const html = render(
      <CommerceScreen
        name={name}
        props={SCREEN_PROPS[name]}
        fallback={<p data-testid="route-content">Route content</p>}
      />,
    );
    expect(html).toContain(`data-surface="${EXPECTED_SURFACE[name]}"`);
    expect(html).toContain('data-surface-state="ready"');
    expect(html).toContain('data-testid="route-content"');
  });

  it.each(screenNames)("forwards a selected state and explicit state content for %s", (name) => {
    const html = render(
      <CommerceScreen
        name={name}
        props={SCREEN_PROPS[name]}
        fallback={<p>Ready content</p>}
        state="loading"
        stateContent={{ loading: <p>Localized loading</p> }}
      />,
    );
    expect(html).toContain('data-surface-state="loading"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Localized loading");
    expect(html).not.toContain("Ready content");
  });

  it.each(states)("renders the shared storefront state %s", (state) => {
    const html = render(
      <StorefrontTemplate state={state} stateContent={{ [state]: <p>{state} content</p> }}>
        <p>Ready content</p>
      </StorefrontTemplate>,
    );
    expect(html).toContain(`data-surface-state="${state}"`);
    expect(html).toContain(`${state} content`);
    expect(html).not.toContain("Ready content");
  });

  it("renders checkout form/summary/status regions and error semantics", () => {
    const ready = render(
      <CheckoutTemplate
        checkoutForm={<form data-testid="checkout-form" />}
        summary={<aside data-testid="checkout-summary" />}
        status={<p data-testid="checkout-status" />}
      />,
    );
    expect(ready).toContain('data-region="checkout-form"');
    expect(ready).toContain('data-region="checkout-summary"');
    expect(ready).toContain('data-region="checkout-status"');

    const error = render(
      <CheckoutTemplate
        checkoutForm={<form />}
        state="error"
        errorLabelledBy="checkout-error-title"
        stateContent={{ error: <h2 id="checkout-error-title">Checkout unavailable</h2> }}
      />,
    );
    expect(error).toContain('data-surface-state="error"');
    expect(error).toContain('role="region"');
    expect(error).toContain('aria-labelledby="checkout-error-title"');
  });

  it("renders auth and legal surfaces in every applicable state", () => {
    for (const state of states) {
      const auth = render(
        <AuthTemplate
          locale="en"
          title="Sign in"
          state={state}
          stateContent={{ [state]: <p>auth {state}</p> }}
        >
          <form />
        </AuthTemplate>,
      );
      expect(auth).toContain('data-surface="auth"');
      expect(auth).toContain(`data-surface-state="${state}"`);
      expect(auth).toContain(`auth ${state}`);

      const legal = render(
        <LegalTemplate state={state} stateContent={{ [state]: <p>legal {state}</p> }}>
          <p>Policy</p>
        </LegalTemplate>,
      );
      expect(legal).toContain('data-surface="legal"');
      expect(legal).toContain(`data-surface-state="${state}"`);
      expect(legal).toContain(`legal ${state}`);
    }
  });

  it("keeps the error surface labelled and recovery content caller-owned", () => {
    const html = render(
      <ErrorTemplate
        title="Unavailable"
        description="Try again later"
        actions={<a href="/en">Return home</a>}
      >
        <p>Reference 123</p>
      </ErrorTemplate>,
    );
    expect(html).toContain('data-surface="error"');
    expect(html).toContain('data-surface-state="error"');
    expect(html).toContain('role="region"');
    expect(html).toContain("Unavailable");
    expect(html).toContain("Reference 123");
    expect(html).toContain('href="/en"');
  });

  it("resolves PromoBar and CartDrawer through typed slot overrides", () => {
    registerSlotOverride("PromoBar", () => <div data-testid="promo-override">Promo override</div>);
    registerSlotOverride("CartDrawer", () => <div data-testid="cart-override">Cart override</div>);

    const promo = render(
      <StoreSlot name="PromoBar" fallback={() => <div>Default promo</div>} slotProps={{}} />,
    );
    const cart = render(
      <StoreSlot name="CartDrawer" fallback={() => <div>Default cart</div>} slotProps={{}} />,
    );

    expect(promo).toContain("Promo override");
    expect(promo).not.toContain("Default promo");
    expect(cart).toContain("Cart override");
    expect(cart).not.toContain("Default cart");
  });

  it("keeps route-owned paging outside a screen override that ignores children", () => {
    // The bundled editorial-reference CatalogScreen renders `props.products`
    // and never `children`. That is allowed by the contract, so any navigation
    // the route nests inside its fallback disappears under that pack — which
    // is exactly how ISS-190 briefly stranded shoppers on page 1 with a
    // 24-row window. `children` must therefore be disposable.
    registerCommerceScreen("CatalogScreen", ({ products }) => (
      <main data-screen="catalog">
        {products.map((product) => (
          <p key={product.id}>{product.title}</p>
        ))}
      </main>
    ));

    const html = render(
      <CommerceScreen
        name="CatalogScreen"
        props={{
          ...SCREEN_PROPS.CatalogScreen,
          products: [{ id: "p1", slug: "a", title: "A", priceInCents: 100, currency: "USD" }],
          totalCount: 30,
        }}
        fallback={<p data-testid="catalog-grid">Grid</p>}
      />,
    );

    // The pack's own markup wins, and it drops the fallback entirely.
    expect(html).toContain('data-screen="catalog"');
    expect(html).not.toContain('data-testid="catalog-grid"');
  });

  it("lets an institutional override retain the route body", () => {
    registerCommerceScreen("AboutScreen", ({ children }) => <article>{children}</article>);
    const html = render(
      <CommerceScreen
        name="AboutScreen"
        props={SCREEN_PROPS.AboutScreen}
        fallback={<p data-testid="about-body">Mission and values</p>}
      />,
    );
    expect(html).toContain("<article>");
    expect(html).toContain("Mission and values");
  });
});

describe("storefront invariant source guards (ISS-204 AC-05/06)", () => {
  const root = process.cwd();
  const source = (path: string) => readFileSync(join(root, path), "utf8");

  it("keeps every localized page within the 250-line surface budget", () => {
    const pages: string[] = [];
    const walk = (directory: string) => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const fullPath = join(directory, entry.name);
        if (entry.isDirectory()) walk(fullPath);
        else if (entry.name === "page.tsx") pages.push(fullPath);
      }
    };
    walk(join(root, "src/app/[locale]"));
    const overBudget = pages
      .map((file) => ({
        file: file.slice(root.length + 1),
        lines: readFileSync(file, "utf8").split("\n").length,
      }))
      .filter((entry) => entry.lines > 250);
    expect(overBudget).toEqual([]);
  });

  it("keeps catalog paging outside the replaceable catalog screen", () => {
    // A theme pack may ignore `children`, so the footer and the out-of-range
    // recovery must be rendered as siblings of <CommerceScreen>, never nested
    // in the fallback it replaces.
    const page = source("src/app/[locale]/catalog/page.tsx");
    const screenStart = page.indexOf("<CommerceScreen");
    const screenEnd = page.indexOf("/>", screenStart);
    const pagination = page.indexOf("<CatalogPagination");

    expect(screenStart).toBeGreaterThan(-1);
    expect(pagination).toBeGreaterThan(screenEnd);
    // And the fallback must not be where they live.
    const fallbackIndex = page.indexOf("fallback={content}");
    expect(fallbackIndex).toBeGreaterThan(screenStart);
    expect(fallbackIndex).toBeLessThan(screenEnd);
  });

  it("keeps statutory identity outside the replaceable footer", () => {
    const layout = source("src/app/[locale]/layout.tsx");
    const footerSlot = layout.indexOf('<StoreSlot\n                  name="Footer"');
    const statutoryIdentity = layout.indexOf("<StatutoryIdentity");
    expect(footerSlot).toBeGreaterThan(-1);
    expect(statutoryIdentity).toBeGreaterThan(footerSlot);
  });

  it("keeps legal draft/integrity warnings outside the replaceable screen", () => {
    const legalView = source("src/components/sections/legal-document-view.tsx");
    const warning = legalView.indexOf('data-testid="legal-draft-banner"');
    const screen = legalView.indexOf("<CommerceScreen");
    expect(warning).toBeGreaterThan(-1);
    expect(screen).toBeGreaterThan(warning);
  });

  it("keeps checkout on the shared action and consent boundary", () => {
    const checkout = source("src/app/[locale]/checkout/page.tsx");
    expect(checkout).toContain("checkoutAction(formData)");
    expect(checkout).toContain("<LegalConsent");
    expect(checkout).not.toMatch(/from\s+["']@\/modules\/orders\/service["']/);
  });
});
