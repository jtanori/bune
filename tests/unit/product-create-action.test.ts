import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  redirect: vi.fn((url: string): never => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));
vi.mock("@/modules/auth/service", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/modules/catalog/service", () => ({
  catalogService: { createProduct: mocks.create, updateProduct: mocks.update },
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
import { createProductAction, updateProductAction } from "@/app/actions/admin";

function form(extra: Record<string, string> = {}) {
  const data = new FormData();
  for (const [name, value] of Object.entries({
    locale: "en",
    productTitle: "A product",
    productSlug: "a-product",
    productSku: "SKU-A",
    productPrice: "100",
    productInitialStock: "3",
    ...extra,
  }))
    data.set(name, value);
  return data;
}

beforeEach(() => {
  mocks.user.mockReset().mockResolvedValue({ role: "admin" });
  mocks.create.mockReset().mockResolvedValue({ id: "created-id" });
  mocks.update.mockReset().mockResolvedValue(undefined);
  mocks.redirect.mockClear();
});

describe("ISS-170 create product action", () => {
  it("sends all extended fields through schema validation to the service", async () => {
    const categoryId = "11111111-1111-4111-8111-111111111111";
    await expect(
      createProductAction(
        form({
          productType: "digital",
          categoryId,
          productAttributes: JSON.stringify({ material: "paper" }),
          metadata: JSON.stringify({ featured: true }),
          images: JSON.stringify([
            { url: "https://example.com/product.jpg", altText: "Product", sortOrder: 2 },
          ]),
          options: JSON.stringify([
            {
              name: "Size",
              type: "select",
              required: true,
              values: [{ value: "Small", priceDeltaInCents: 50 }],
            },
          ]),
        }),
      ),
    ).rejects.toThrow("REDIRECT:/en/admin/products/created-id/edit?success=created");
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({
      productType: "digital",
      categoryId,
      attributes: { material: "paper" },
      metadata: { featured: true },
      images: [{ url: "https://example.com/product.jpg", altText: "Product", sortOrder: 2 }],
      options: [
        {
          name: "Size",
          type: "select",
          required: true,
          values: [{ value: "Small", priceDeltaInCents: 50 }],
        },
      ],
      variants: [{ sku: "SKU-A", priceInCents: 100, initialStock: 3 }],
    });
  });
  it("preserves defaults for old clients", async () => {
    await expect(createProductAction(form())).rejects.toThrow("REDIRECT:");
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({
      productType: "physical",
      attributes: {},
      metadata: {},
      options: [],
      variants: [{ initialStock: 3 }],
    });
  });
  it.each([
    ["productAttributes", "{"],
    ["productAttributes", '{"color":1}'],
    ["metadata", "[]"],
    ["images", "{}"],
    ["images", '[{"url":"not-a-url"}]'],
    ["options", '[{"name":"Size","type":"select","values":[]}]'],
    ["categoryId", "not-a-uuid"],
    ["productType", "unknown"],
  ])("rejects invalid %s without writing", async (key, value) => {
    await expect(createProductAction(form({ [key]: value }))).rejects.toThrow(
      "REDIRECT:/en/admin/products/new?error=invalid_input",
    );
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it.each([null, { role: "collaborator" }])(
    "denies callers without catalog:manage",
    async (user) => {
      mocks.user.mockResolvedValue(user);
      await expect(createProductAction(form({ locale: "es-MX" }))).rejects.toThrow(
        "REDIRECT:/es-MX/login",
      );
      expect(mocks.create).not.toHaveBeenCalled();
    },
  );
  it("retains the duplicate redirect", async () => {
    mocks.create.mockRejectedValue({ cause: { code: "23505" } });
    await expect(createProductAction(form())).rejects.toThrow(
      "REDIRECT:/en/admin/products/new?error=duplicate_slug",
    );
  });
});

describe("ISS-117 update product action error classification", () => {
  const productId = "22222222-2222-4222-8222-222222222222";
  const editBack = `REDIRECT:/en/admin/products/${productId}/edit`;

  function updateForm(extra: Record<string, string> = {}) {
    const data = form();
    for (const [name, value] of Object.entries({
      productId,
      locale: "en",
      title: "Edited product",
      slug: "edited-product",
      variants: "[]",
      options: "[]",
      attributes: "{}",
      ...extra,
    }))
      data.set(name, value);
    return data;
  }

  it("maps a typed unique violation (unwrapped from a cause) to slug_taken", async () => {
    mocks.update.mockRejectedValue({ cause: { code: "23505" } });
    await expect(updateProductAction(updateForm())).rejects.toThrow(
      `${editBack}?error=slug_taken`,
    );
  });

  it("does not classify an unexpected error by its message text", async () => {
    // DBSEC-03: an arbitrary Error whose message merely contains "duplicate
    // key" or "slug" must not be treated as a unique violation.
    mocks.update.mockRejectedValue(new Error("duplicate key value violates slug constraint"));
    await expect(updateProductAction(updateForm())).rejects.toThrow(
      `${editBack}?error=save_failed`,
    );
  });

  it("redirects to the saved state on success", async () => {
    await expect(updateProductAction(updateForm())).rejects.toThrow(`${editBack}?success=saved`);
  });
});
