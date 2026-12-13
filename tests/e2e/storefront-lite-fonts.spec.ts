import { expect, test } from "@playwright/test";
import { waitForStreamedContent } from "./helpers/streaming";

const weights = [400, 500, 600, 700, 900];
const sample = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789ÁÉÍÓÚÜÑáéíóúüñ¡¿";

for (const locale of ["en", "es-MX"]) {
  test(`Lite: ${locale} renders the full Latin sample with versioned Montserrat files`, async ({
    page,
  }) => {
    await page.goto(`/${locale}`);
    await waitForStreamedContent(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "bune-retail");

    // Inherit the deployed body font, exercising even weights absent from today's catalog.
    const requests = await page.evaluate(
      async ({ weights, sample }) => {
        for (const weight of weights) {
          const line = document.createElement("span");
          line.id = `probe-${weight}`;
          line.style.fontWeight = String(weight);
          line.textContent = sample;
          document.body.append(line);
        }
        await Promise.all(weights.map((w) => document.fonts.load(`${w} 16px Montserrat`, sample)));
        await document.fonts.ready;
        return performance.getEntriesByType("resource").map((entry) => entry.name);
      },
      { weights, sample },
    );

    // A successfully loaded WOFF2 can still fall back for almost every glyph.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    const urls = requests.map((name) => new URL(name));
    expect(urls.some(({ pathname }) => pathname.startsWith("/fonts/montserrat/"))).toBe(false);
    for (const weight of weights) {
      const url = urls.find(({ pathname }) => pathname.includes(`/montserrat-${weight}.`));
      expect(url?.origin, `font request for weight ${weight}`).toBe(new URL(page.url()).origin);
      expect(url?.pathname).toMatch(
        new RegExp(`^/_next/static/media/montserrat-${weight}\\.[\\w-]+\\.woff2$`),
      );
      const { nodeId } = await cdp.send("DOM.querySelector", {
        nodeId: root.nodeId,
        selector: `#probe-${weight}`,
      });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts, `weight ${weight}`).toEqual([
        expect.objectContaining({
          familyName: expect.stringMatching(/^Montserrat/),
          isCustomFont: true,
          glyphCount: sample.length,
        }),
      ]);
    }
    await cdp.detach();
  });
}
