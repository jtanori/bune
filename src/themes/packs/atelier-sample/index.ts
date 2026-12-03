import React from "react";
import type { ThemePack } from "../../pack-loader";
import type { HeroSlotProps, ProductCardSlotProps } from "../../slot-contracts";
import { minimalMonoTheme } from "../../presets";

const AtelierHero = (props: HeroSlotProps) => {
  return React.createElement(
    "section",
    {
      className: "relative py-24 px-6 md:px-12 bg-surface text-surface-foreground border-b border-border/40 text-center font-serif",
      "data-slot": "hero",
    },
    props.badge &&
      React.createElement(
        "span",
        {
          className: "inline-block mb-4 px-3 py-1 text-xs tracking-widest uppercase rounded-full bg-primary/10 text-primary font-mono",
        },
        props.badge
      ),
    React.createElement("h1", { className: "text-4xl md:text-6xl font-light tracking-tight max-w-3xl mx-auto" }, props.title || "Curated Craft & Design"),
    props.subtitle &&
      React.createElement("p", { className: "mt-4 text-lg md:text-xl text-muted font-sans max-w-xl mx-auto" }, props.subtitle),
    props.ctaHref &&
      React.createElement(
        "div",
        { className: "mt-8 flex justify-center gap-4 font-sans" },
        React.createElement(
          "a",
          {
            href: props.ctaHref,
            className: "inline-flex items-center px-6 py-3 rounded-full bg-primary text-primary-foreground font-medium text-sm transition-opacity hover:opacity-90",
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
      className: "group rounded-xl border border-border/30 bg-surface p-4 transition-all hover:shadow-lg",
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
        : React.createElement("span", { className: "text-xs font-mono text-muted" }, props.productType || "item")
    ),
    React.createElement(
      "h3",
      { className: "font-serif text-lg font-medium tracking-tight text-surface-foreground truncate" },
      props.title
    ),
    React.createElement(
      "div",
      { className: "mt-2 flex items-center justify-between" },
      React.createElement(
        "span",
        { className: "text-sm font-semibold text-primary font-mono" },
        `$${(props.priceInCents / 100).toFixed(2)} ${props.currency.toUpperCase()}`
      ),
      props.onAddToCart &&
        React.createElement(
          "button",
          {
            type: "button",
            onClick: props.onAddToCart,
            className: "px-3 py-1.5 rounded-full bg-primary/10 text-primary text-xs font-medium hover:bg-primary hover:text-primary-foreground transition-colors",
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
    ...minimalMonoTheme,
    id: "atelier-sample",
    name: "Atelier Sample Preset",
    description: "Curated warm palette with refined accents",
    tokens: {
      colors: {
        primary: "#9C4221",
        primaryForeground: "#FFFFFF",
        primaryHover: "#7C341A",
        secondary: "#D4A373",
        secondaryForeground: "#2E1C14",
        accent: "#CCD5AE",
        accentForeground: "#2E1C14",
        background: "#FAEDCD",
        surface: "#FEFAE0",
        surfaceForeground: "#283618",
        surfaceMuted: "#E9D8A6",
        border: "#DDA15E",
        muted: "#606C38",
        destructive: "#BC4749",
        destructiveForeground: "#FFFFFF",
        success: "#2A9D8F",
        warning: "#E76F51",
      },
      fonts: {
        sans: "Inter, system-ui, -apple-system, sans-serif",
        serif: "Playfair Display, Georgia, Cambria, serif",
        mono: "JetBrains Mono, monospace",
      },
      radii: {
        sm: "0.25rem",
        md: "0.5rem",
        lg: "0.75rem",
        full: "9999px",
      },
      shadows: {
        sm: "0 1px 2px 0 rgba(0, 0, 0, 0.05)",
        md: "0 4px 6px -1px rgba(0, 0, 0, 0.1)",
        lg: "0 10px 15px -3px rgba(0, 0, 0, 0.1)",
      },
    },
  },
  slots: {
    HeroSection: AtelierHero,
    ProductCard: AtelierProductCard,
  },
};

export default atelierSampleThemePack;
