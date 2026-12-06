import React from "react";
import type { CommerceScreensPack } from "../../screen-registry";
import type { LandingScreenProps, CatalogScreenProps } from "../../screen-contracts";

const EditorialLandingScreen = (props: LandingScreenProps) => {
  return React.createElement(
    "main",
    { className: "min-h-screen bg-surface-page text-fg-default px-6 py-12 max-w-7xl mx-auto font-serif", "data-screen": "landing" },
    React.createElement("header", { className: "text-center my-12" },
      React.createElement("h1", { className: "text-5xl font-light tracking-tight" }, "Editorial Reference Atelier"),
      React.createElement("p", { className: "mt-4 text-fg-muted font-sans text-lg" }, "Seamlessly integrated full-screen commerce experience.")
    ),
    props.featuredProducts && props.featuredProducts.length > 0 &&
      React.createElement("section", { className: "mt-12" },
        React.createElement("h2", { className: "text-2xl font-serif mb-6 border-b border-border-default/40 pb-2" }, "Curated Selection"),
        React.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6 font-sans" },
          props.featuredProducts.map((p) =>
            React.createElement("div", { key: p.id, className: "p-4 rounded-xl border border-border-default/50 bg-surface-card" },
              React.createElement("p", { className: "font-serif font-medium text-lg" }, p.title),
              React.createElement("p", { className: "text-sm text-brand-primary font-mono mt-1" }, `$${(p.priceInCents / 100).toFixed(2)} ${p.currency}`)
            )
          )
        )
      )
  );
};

const EditorialCatalogScreen = (props: CatalogScreenProps) => {
  return React.createElement(
    "main",
    { className: "min-h-screen bg-surface-page text-fg-default px-6 py-12 max-w-7xl mx-auto font-serif", "data-screen": "catalog" },
    React.createElement("header", { className: "mb-8 pb-4 border-b border-border-default/40 flex justify-between items-end" },
      React.createElement("h1", { className: "text-4xl font-light" }, "Full Catalog"),
      React.createElement("span", { className: "text-sm font-mono text-fg-muted font-sans" }, `${props.totalCount} item(s)`)
    ),
    React.createElement("div", { className: "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 font-sans" },
      props.products.map((p) =>
        React.createElement("div", { key: p.id, className: "p-4 rounded-xl border border-border-default/50 bg-surface-card" },
          React.createElement("p", { className: "font-serif font-medium text-lg" }, p.title),
          React.createElement("p", { className: "text-sm text-brand-primary font-mono mt-1" }, `$${(p.priceInCents / 100).toFixed(2)} ${p.currency}`)
        )
      )
    )
  );
};

export const editorialReferenceScreensPack: CommerceScreensPack = {
  name: "editorial-reference",
  version: "1.0.0",
  description: "Reference full-screen theme pack for editorial and luxury storefronts",
  author: "Commerce Starter Team",
  screens: {
    LandingScreen: EditorialLandingScreen,
    CatalogScreen: EditorialCatalogScreen,
  },
};

export default editorialReferenceScreensPack;
