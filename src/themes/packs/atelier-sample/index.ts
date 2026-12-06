import React from "react";
import type { ThemePack } from "../../pack-loader";
import type { HeroSlotProps, ProductCardSlotProps } from "../../slot-contracts";
import { warmEditorialTheme } from "../../presets";

const AtelierHero = (props: HeroSlotProps) => {
  return React.createElement(
    "section",
    {
      className: "relative py-24 px-6 md:px-12 bg-surface-card text-fg-default border-b border-border-default/40 text-center font-serif",
      "data-slot": "hero",
    },
    props.badge &&
      React.createElement(
        "span",
        {
          className: "inline-block mb-4 px-3 py-1 text-xs tracking-widest uppercase rounded-full bg-brand-primary/10 text-brand-primary font-mono",
        },
        props.badge
      ),
    React.createElement("h1", { className: "text-4xl md:text-6xl font-light tracking-tight max-w-3xl mx-auto" }, props.title || "Curated Craft & Design"),
    props.subtitle &&
      React.createElement("p", { className: "mt-4 text-lg md:text-xl text-fg-muted font-sans max-w-xl mx-auto" }, props.subtitle),
    props.ctaHref &&
      React.createElement(
        "div",
        { className: "mt-8 flex justify-center gap-4 font-sans" },
        React.createElement(
          "a",
          {
            href: props.ctaHref,
            className: "inline-flex items-center px-6 py-3 rounded-full bg-brand-primary text-brand-primary-fg font-medium text-sm transition-opacity hover:opacity-90",
          },
          props.ctaText || "Explore Catalog"
        )
      )
  );
};

const AtelierProductCard = (props: ProductCardSlotProps) => {
  return React.createElement(
    "article",
    {
      className: "group rounded-xl border border-border-default/30 bg-surface-card p-4 transition-all hover:shadow-lg",
      "data-slot": "product-card",
    },
    React.createElement(
      "div",
      { className: "aspect-square w-full rounded-lg bg-surface-muted/30 overflow-hidden flex items-center justify-center mb-4" },
      props.thumbnailUrl
        ? React.createElement("img", {
            src: props.thumbnailUrl,
            alt: props.title,
            className: "h-full w-full object-cover transition-transform duration-300 group-hover:scale-105",
          })
        : React.createElement("span", { className: "text-xs font-mono text-fg-muted" }, props.productType || "item")
    ),
    React.createElement(
      "h3",
      { className: "font-serif text-lg font-medium tracking-tight text-fg-default truncate" },
      props.title
    ),
    React.createElement(
      "div",
      { className: "mt-2 flex items-center justify-between" },
      React.createElement(
        "span",
        { className: "text-sm font-semibold text-brand-primary font-mono" },
        `$${(props.priceInCents / 100).toFixed(2)} ${props.currency.toUpperCase()}`
      ),
      props.onAddToCart &&
        React.createElement(
          "button",
          {
            type: "button",
            onClick: props.onAddToCart,
            className: "px-3 py-1.5 rounded-full bg-brand-primary/10 text-brand-primary text-xs font-medium hover:bg-brand-primary-hover hover:text-brand-primary-fg transition-colors",
          },
          "Add"
        )
    )
  );
};

export const atelierSampleThemePack: ThemePack = {
  name: "atelier-sample",
  version: "1.0.0",
  description: "Editorial craft & studio theme pack with serif headings and minimalist card surfaces",
  author: "Commerce Starter Team",
  preset: {
    ...warmEditorialTheme,
    id: "atelier-sample",
    name: "Atelier Sample Preset",
    description: "Curated warm palette with refined accents and editorial surfaces",
  },
  slots: {
    HeroSection: AtelierHero,
    ProductCard: AtelierProductCard,
  },
};

export default atelierSampleThemePack;
