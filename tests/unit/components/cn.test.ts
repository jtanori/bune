import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";

describe("cn()", () => {
  it("joins conditional values and drops falsy entries", () => {
    expect(cn("p-2", false && "p-4", undefined, null, "text-sm")).toBe("p-2 text-sm");
  });

  it("lets the caller win on conflicting utilities", () => {
    expect(cn("bg-brand-primary", "bg-surface-card")).toBe("bg-surface-card");
    expect(cn("text-sm", "text-base")).toBe("text-base");
  });

  it("merges the semantic token families this repository maps", () => {
    // Stock tailwind-merge does not know these names; without the extension in
    // src/lib/cn.ts both classes survive and CSS source order decides.
    expect(cn("h-control-md", "h-full")).toBe("h-full");
    expect(cn("px-control-padding", "px-4")).toBe("px-4");
    expect(cn("rounded-control", "rounded-full")).toBe("rounded-full");
    expect(cn("shadow-xs", "shadow-overlay")).toBe("shadow-overlay");
    expect(cn("max-w-page", "max-w-prose")).toBe("max-w-prose");
    expect(cn("z-sticky", "z-modal")).toBe("z-modal");
    expect(cn("duration-fast", "duration-slow")).toBe("duration-slow");
    expect(cn("ease-standard", "ease-exit")).toBe("ease-exit");
    expect(cn("w-icon-md", "w-4")).toBe("w-4");
    expect(cn("bg-surface-card", "bg-surface-card/80")).toBe("bg-surface-card/80");
  });

  it("keeps unrelated utilities from the same family", () => {
    expect(cn("text-sm", "text-fg-muted")).toBe("text-sm text-fg-muted");
  });

  it("accepts arrays and objects", () => {
    expect(cn(["p-2", { "text-sm": true, "text-lg": false }])).toBe("p-2 text-sm");
  });
});

describe("formatMoney (the single formatter behind the Money atom)", () => {
  it("formats integer minor units with Intl", () => {
    expect(formatMoney(1999, "USD", "en-US")).toBe("$19.99");
    expect(formatMoney(35000, "MXN", "es-MX")).toContain("350.00");
    expect(formatMoney(0, "USD", "en-US")).toBe("$0.00");
  });

  it("degrades instead of throwing on hostile inputs", () => {
    expect(() => formatMoney(1999, "USD", "")).not.toThrow();
    expect(formatMoney(1999, "USD", "")).toBe("$19.99");
    expect(formatMoney(1999, "us", "en-US")).toBe("$19.99");
    expect(formatMoney(Number.NaN, "USD", "en-US")).toBe("$0.00");
  });

  it("is the implementation the pricing module re-exports", () => {
    const calculator = readFileSync(
      path.resolve(process.cwd(), "src/modules/pricing/calculator.ts"),
      "utf8",
    );
    expect(calculator).toContain('from "@/lib/money"');
    expect(calculator).not.toContain("toFixed");
  });
});
