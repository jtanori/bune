import fs from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => fs.readFileSync(path, "utf8");

describe("legal server boundary and route wiring (LEG-AC-03/10/11)", () => {
  it("keeps legal config server-only and caches by the legal tag", () => {
    const source = read("src/config/legal.ts");
    expect(source).toContain('import "server-only"');
    expect(source).toContain('tags: ["legal"]');
    expect(source).not.toMatch(/process\.env\.NEXT_PUBLIC_/);
    const footer = read("src/components/layout/footer.tsx");
    expect(footer).not.toMatch(
      /from ["'].*(?:config\/legal|compliance\/repository|infrastructure\/db)/,
    );
    expect(footer).toContain("legalIdentity.address");
    expect(footer).not.toContain("storeConfig.brand.address");
    expect(read("src/app/[locale]/layout.tsx")).toContain("getLegalIdentity(locale)");
  });

  it.each(["privacy", "terms", "cookies", "shipping", "refunds", "accessibility"])(
    "routes %s through the shared server component",
    (key) => {
      const source = read(`src/app/[locale]/${key}/page.tsx`);
      expect(source).toContain("LegalDocumentPage");
      expect(source).toContain(`documentKey="${key}"`);
      expect(source).not.toContain('"use client"');
    },
  );

  it("does not hard-code the previous legal date or render raw DB HTML", () => {
    const layout = read("src/components/sections/legal-page-layout.tsx");
    const view = read("src/components/sections/legal-document-view.tsx");
    expect(layout).not.toContain("2025-02-01");
    expect(layout).toContain("dateTime={lastUpdated}");
    expect(layout + view).not.toContain("dangerouslySetInnerHTML");
  });

  it("links new public routes and provides both locale labels", () => {
    const config = read("src/config/store.config.ts");
    for (const route of ["refunds", "accessibility"]) {
      expect(config).toContain(`href: "/${route}"`);
      for (const locale of ["en", "es-MX"]) {
        expect(
          JSON.parse(read(`messages/${locale}.json`)).Navigation.footerLinks[route],
        ).toBeTruthy();
      }
    }
  });
});
