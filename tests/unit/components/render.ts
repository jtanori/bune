import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * Renders a component tree to static HTML for atom assertions.
 *
 * The unit environment is `node` (vitest.config.ts) and no DOM testing library is
 * installed, so atoms are asserted on their *output*: the markup, the ARIA/data
 * attributes, and the merged class list. That is exactly what ISS-201's
 * acceptance criteria describe (variants, states, class merge, ref/rest, ARIA),
 * and it runs against the same `react-dom/server` path the app uses for server
 * components.
 */
export function render(element: React.ReactElement): string {
  return renderToStaticMarkup(element);
}

/** Extracts the `class` attribute of the first element that has one. */
export function classOf(html: string): string {
  const match = /class="([^"]*)"/.exec(html);
  return match?.[1] ?? "";
}

/** Parses simple `attribute="value"` pairs off the root element's tag. */
export function attrsOf(html: string): Record<string, string> {
  const tag = /^<[a-zA-Z]+([^>]*)>/.exec(html)?.[1] ?? "";
  const attrs: Record<string, string> = {};
  for (const match of tag.matchAll(/([a-zA-Z-]+)(?:="([^"]*)")?/g)) {
    if (!match[1]) continue;
    attrs[match[1]] = match[2] ?? "";
  }
  return attrs;
}

/** True when the class list contains the utility (exact token, not prefix). */
export function hasClass(html: string, utility: string): boolean {
  return classOf(html).split(/\s+/).includes(utility);
}

/**
 * A tiny typed React element with a stable test id. Used instead of `@testing-library`
 * because the tests assert rendered markup, not user events.
 */
export function Stub({ label = "stub" }: { label?: string }) {
  return React.createElement("span", { "data-testid": "stub" }, label);
}

/** First opening tag matching `name`, e.g. `input` or `select`. */
export function tagAttrs(html: string, name: string): Record<string, string> {
  const tag = new RegExp(`<${name}\\b([^>]*)>`, "i").exec(html)?.[1] ?? "";
  const attrs: Record<string, string> = {};
  for (const match of tag.matchAll(/([a-zA-Z-]+)(?:="([^"]*)")?/g)) {
    if (!match[1]) continue;
    attrs[match[1]] = match[2] ?? "";
  }
  return attrs;
}

/** Class list of the first opening tag matching `name`. */
export function tagClass(html: string, name: string): string[] {
  return (tagAttrs(html, name).class ?? "").split(/\s+/).filter(Boolean);
}
