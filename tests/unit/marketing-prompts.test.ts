import { describe, expect, it } from "vitest";
import {
  buildMarketingPrompts,
  MARKETING_PROMPT_IDS,
  type ProductPromptInput,
} from "@/modules/catalog/marketing-prompts";

/**
 * ISS-116 (PRMPT-AC-05): pin the deterministic prompt builder — stable output
 * for fixed input, locale switch, field inclusion (attributes / options /
 * sale), and empty-input fallbacks.
 */
const FULL_PRODUCT: ProductPromptInput = {
  title: "Minimalist Wool Hoodie",
  description: "Crafted from 100% merino wool for natural temperature regulation.",
  attributes: { Material: "Merino wool", Fit: "Relaxed", Origin: "Portugal" },
  productType: "physical",
  variants: [
    { name: "M", priceInCents: 12000, compareAtPriceInCents: 15000, currency: "USD" },
    { name: "L", priceInCents: 12000, currency: "USD" },
  ],
  customOptions: [
    { name: "Embroidery", type: "text", values: [] },
    { name: "Gift wrap", type: "select", values: ["None", "Premium box"] },
  ],
};

const BARE_PRODUCT: ProductPromptInput = {
  title: "Sticker Pack",
};

describe("Unit: marketing prompt builder (ISS-116)", () => {
  it("always returns exactly the 5 drafts in stable id order", () => {
    for (const product of [FULL_PRODUCT, BARE_PRODUCT]) {
      for (const locale of ["en", "es-MX"] as const) {
        const drafts = buildMarketingPrompts(product, locale);
        expect(drafts).toHaveLength(5);
        expect(drafts.map((d) => d.id)).toEqual([...MARKETING_PROMPT_IDS]);
        for (const draft of drafts) {
          expect(draft.title).toBeTruthy();
          expect(draft.prompt).toBeTruthy();
        }
      }
    }
  });

  it("is deterministic — identical input yields byte-identical output", () => {
    const a = buildMarketingPrompts(FULL_PRODUCT, "en");
    const b = buildMarketingPrompts(FULL_PRODUCT, "en");
    expect(a).toEqual(b);
    // Attribute key order in the source object must not leak into output.
    const reordered: ProductPromptInput = {
      ...FULL_PRODUCT,
      attributes: { Origin: "Portugal", Material: "Merino wool", Fit: "Relaxed" },
    };
    expect(buildMarketingPrompts(reordered, "en")).toEqual(a);
  });

  it("includes attributes, personalization options, and the sale urgency branch", () => {
    const drafts = buildMarketingPrompts(FULL_PRODUCT, "en");
    const byId = Object.fromEntries(drafts.map((d) => [d.id, d.prompt]));

    // Attributes (ISS-113) surface in the long-form + bullets drafts.
    expect(byId["long-form-description"]).toContain("Merino wool");
    expect(byId["bullet-features"]).toContain("Material: Merino wool");

    // Customization options (ISS-115) are mentioned as personalization.
    expect(byId["seo-meta-description"]).toContain("personalize");
    expect(byId["seo-meta-description"]).toContain("Embroidery");

    // Sale (compareAt 15000 > price 12000) yields urgency with both prices.
    expect(byId["short-ad-copy"]).toContain("urgency");
    expect(byId["short-ad-copy"]).toContain("$120.00");
    expect(byId["short-ad-copy"]).toContain("$150.00");
  });

  it("omits the sale branch when no variant is discounted", () => {
    const noSale: ProductPromptInput = {
      ...FULL_PRODUCT,
      variants: [{ name: "M", priceInCents: 12000, currency: "USD" }],
    };
    const ad = buildMarketingPrompts(noSale, "en").find(
      (d) => d.id === "short-ad-copy",
    )!;
    expect(ad.prompt).not.toContain("urgency");
    expect(ad.prompt).not.toContain("was");
  });

  it("switches templates by locale (en vs es-MX titles differ)", () => {
    const en = buildMarketingPrompts(FULL_PRODUCT, "en");
    const es = buildMarketingPrompts(FULL_PRODUCT, "es-MX");
    expect(en.map((d) => d.title)).not.toEqual(es.map((d) => d.title));
    expect(es[0]!.title).toBe("Meta descripción SEO");
    // Same ids in both locales.
    expect(es.map((d) => d.id)).toEqual(en.map((d) => d.id));
  });

  it("falls back gracefully for empty input (no undefined/blank leakage)", () => {
    const drafts = buildMarketingPrompts(BARE_PRODUCT, "en");
    for (const draft of drafts) {
      expect(draft.prompt).not.toContain("undefined");
      expect(draft.prompt).not.toContain("null");
      expect(draft.prompt.trim().length).toBeGreaterThan(0);
    }
    // Bullets draft still instructs deriving from name/type when no specs.
    const bullets = drafts.find((d) => d.id === "bullet-features")!;
    expect(bullets.prompt).toContain("Sticker Pack");
  });

  it("defaults an unknown locale to the English templates", () => {
    const en = buildMarketingPrompts(FULL_PRODUCT, "en");
    // @ts-expect-error intentionally passing an unsupported locale
    const fallback = buildMarketingPrompts(FULL_PRODUCT, "fr-FR");
    expect(fallback.map((d) => d.prompt)).toEqual(en.map((d) => d.prompt));
  });
});

describe("Unit: marketing prompt snapshots (ISS-116 PRMPT-AC-05)", () => {
  it("matches the en snapshot for a fully-loaded product", () => {
    expect(buildMarketingPrompts(FULL_PRODUCT, "en")).toMatchSnapshot();
  });

  it("matches the es-MX snapshot for a fully-loaded product", () => {
    expect(buildMarketingPrompts(FULL_PRODUCT, "es-MX")).toMatchSnapshot();
  });

  it("matches the snapshot for a bare product (fallback path)", () => {
    expect(buildMarketingPrompts(BARE_PRODUCT, "en")).toMatchSnapshot();
  });
});
