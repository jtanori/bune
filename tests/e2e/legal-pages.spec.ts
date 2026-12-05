import { expect, test } from "@playwright/test";

const pages = [
  { key: "privacy", en: "Privacy Policy", es: "Aviso de Privacidad" },
  { key: "terms", en: "Terms of Service", es: "Términos y Condiciones" },
  { key: "cookies", en: "Cookie Policy", es: "Política de Cookies" },
  { key: "shipping", en: "Shipping Policy", es: "Política de Envíos" },
  {
    key: "refunds",
    en: "Returns, Refunds & Cancellations",
    es: "Devoluciones, Reembolsos y Cancelaciones",
  },
  { key: "accessibility", en: "Accessibility Statement", es: "Declaración de Accesibilidad" },
];

test.describe("Public legal documents (LEG-AC-02–05/11)", () => {
  for (const locale of ["en", "es-MX"] as const) {
    test(`renders all six ${locale} documents with explicit draft status and footer links`, async ({
      page,
    }) => {
      for (const route of pages) {
        const response = await page.goto(`/${locale}/${route.key}`);
        expect(response?.status()).toBe(200);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(
          locale === "en" ? route.en : route.es,
        );
        const document = page.getByTestId("legal-document");
        await expect(document).toHaveAttribute("data-legal-key", route.key);
        await expect(page.getByTestId("legal-draft-banner")).toBeVisible();
        await expect(page.getByTestId("legal-version")).toHaveText(`base/${route.key}/${locale}@1`);
        await expect(document.locator("time")).toHaveAttribute(
          "datetime",
          "2026-12-03T00:00:00.000Z",
        );
        expect(await document.innerText()).not.toContain("{{");
        await expect(page.locator(`footer a[href="/${locale}/refunds"]`)).toBeVisible();
        await expect(page.locator(`footer a[href="/${locale}/accessibility"]`)).toBeVisible();
      }
    });
  }

  test("preserves cookie preferences after moving the document to server rendering", async ({
    page,
  }) => {
    await page.goto("/en/cookies");
    await page.getByTestId("cookie-accept-all").click();
    await page.getByRole("button", { name: "Open Cookie Preferences Modal" }).click();
    await expect(page.getByTestId("cookie-modal")).toBeVisible();
  });
});
