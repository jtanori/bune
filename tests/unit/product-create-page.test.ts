import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), query: vi.fn() }));
vi.mock("@/modules/auth/service", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/infrastructure/db/client", () => ({ db: { select: () => ({ from: mocks.query }) } }));
vi.mock("@/app/actions/admin", () => ({ createProductAction: vi.fn() }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
import NewProductPage from "@/app/[locale]/admin/products/new/page";

const params = Promise.resolve({ locale: "en" });
beforeEach(() => {
  mocks.user.mockReset();
  mocks.query.mockReset();
});

describe("product-create route", () => {
  it("rejects unauthorized callers before querying categories", async () => {
    mocks.user.mockResolvedValue({ role: "collaborator" });
    await expect(NewProductPage({ params, searchParams: Promise.resolve({}) })).rejects.toThrow(
      "REDIRECT:/en/login",
    );
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it("renders original and new labelled fields and validation feedback", async () => {
    mocks.user.mockResolvedValue({ role: "admin" });
    mocks.query.mockResolvedValue([{ id: "category-id", name: "Category" }]);
    const html = renderToStaticMarkup(
      await NewProductPage({ params, searchParams: Promise.resolve({ error: "invalid_input" }) }),
    );
    expect(html).toContain('data-surface="admin-template"');
    for (const field of [
      "productTitle",
      "productSlug",
      "productDescription",
      "productVariantName",
      "productSku",
      "productPrice",
      "productCurrency",
      "productInitialStock",
      "productType",
      "categoryId",
      "productAttributes",
      "metadata",
      "images",
      "options",
    ]) {
      expect(html).toContain(`for="${field}"`);
      expect(html).toContain(`name="${field}"`);
    }
    expect(html).toContain('value="category-id"');
    expect(html).toContain('aria-describedby="options-hint"');
    expect(html).toContain('role="alert"');
    expect(html).toContain("createInvalidInput");
    expect(html).toContain('pattern="[a-z0-9-]+"');
    expect(html).toContain("focus-visible:ring-focus");
  });
});
