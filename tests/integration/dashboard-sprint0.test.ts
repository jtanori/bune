import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/infrastructure/db/client";
import {
  products,
  productVariants,
  inventoryLevels,
  users,
  categories,
  productImages,
  productOptions,
  productOptionValues,
} from "@/infrastructure/db/schema";
import { and, eq } from "drizzle-orm";
import { cartService } from "@/modules/cart/service";
import { inventoryService } from "@/modules/inventory/service";

/**
 * ISS-170 — dashboard Sprint 0 regressions on the real PostgreSQL stack.
 *
 * Two bugs, both invisible to the test suite that existed:
 *
 *   C-01  the dashboard form submitted `delta`, the action read `adjustment`,
 *         so every adjust threw. Nothing tested the *form's* field name.
 *   C-02a every product created through the dashboard got
 *         available_stock = 0 (the column default) while total_stock was
 *         written, so it was visible in admin and unsellable at checkout.
 *         The existing fixture reproduced the same partial insert and asserted
 *         only total_stock, so it passed while mirroring the bug.
 *
 * These tests deliberately start from the *submitted form shape* and assert on
 * what checkout can actually sell, not on the numbers the action was handed.
 * Asserting the inputs would have passed for both bugs.
 *
 * Sessions are mocked at the auth-service boundary and next/cache is stubbed;
 * see tests/integration/admin-actions.test.ts for why admin-action tests live
 * in few files under the `isolate: false` forks pool.
 */
// Bind action imports to this file's auth/navigation doubles in the shared pool.
vi.hoisted(() => vi.resetModules());
const { getCurrentUserMock } = vi.hoisted(() => ({ getCurrentUserMock: vi.fn() }));

vi.mock("@/modules/auth/service", () => ({ getCurrentUser: getCurrentUserMock }));
vi.mock("next/cache", async () => (await import("../helpers/settings-cache-mock")).nextCacheMock);
// redirect() throws by design in Next; stub it so the action can be awaited and
// the *destination* asserted instead of catching a control-flow exception.
const { redirectMock } = vi.hoisted(() => ({
  redirectMock: vi.fn((url: string) => {
    throw Object.assign(new Error(`NEXT_REDIRECT:${url}`), { digest: `NEXT_REDIRECT;${url}` });
  }),
}));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));

import { adjustInventoryAction } from "@/app/actions/commerce";
import { createProductAction } from "@/app/actions/admin";

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

const ADMIN = {
  id: "00000000-0000-0000-0000-0000000000d1",
  email: "sprint0-admin@example.com",
  role: "admin",
};

let variantId: string;
let productId: string;
const stamp = Date.now();

beforeAll(async () => {
  const [product] = await db
    .insert(products)
    .values({ title: "Sprint0 Stock Product", slug: `sprint0-stock-${stamp}` })
    .returning({ id: products.id });

  const [variant] = await db
    .insert(productVariants)
    .values({
      productId: product!.id,
      name: "Default",
      sku: `SKU-SPRINT0-${stamp}`,
      priceInCents: 1000,
      currency: "USD",
      options: {},
    })
    .returning({ id: productVariants.id });

  productId = product!.id;
  variantId = variant!.id;

  await db.insert(inventoryLevels).values({
    variantId: variant!.id,
    totalStock: 10,
    reservedStock: 0,
    availableStock: 10,
  });
});

afterAll(async () => {
  getCurrentUserMock.mockReset();
  await db.delete(inventoryLevels).where(eq(inventoryLevels.variantId, variantId));
  await db.delete(productVariants).where(eq(productVariants.productId, productId));
  await db.delete(products).where(eq(products.id, productId));
});

describe("ISS-170 C-01: dashboard inventory adjust", () => {
  it("adjusts when the form submits the field name the dashboard renders", async () => {
    getCurrentUserMock.mockResolvedValue(ADMIN);

    // The literal shape src/app/[locale]/admin/page.tsx posts. Renaming the
    // input without renaming the read (the C-01 bug, in reverse) fails here.
    await adjustInventoryAction(formData({ variantId, locale: "en", adjustment: "5" }));

    const [level] = await db
      .select()
      .from(inventoryLevels)
      .where(eq(inventoryLevels.variantId, variantId));

    expect(level!.totalStock).toBe(15);
    // Both columns must move together: availability is read from
    // available_stock (inventory/service.ts:52), never derived from total.
    expect(level!.availableStock).toBe(15);
  });

  it("rejects a downward adjustment below zero instead of clamping", async () => {
    getCurrentUserMock.mockResolvedValue(ADMIN);
    await expect(
      adjustInventoryAction(formData({ variantId, locale: "en", adjustment: "-1000" })),
    ).rejects.toThrow(/stock_below_reserved/);

    const [level] = await db
      .select()
      .from(inventoryLevels)
      .where(eq(inventoryLevels.variantId, variantId));

    expect(level!.totalStock).toBe(15);
    expect(level!.availableStock).toBe(15);
  });

  it("redirects instead of throwing when the adjustment is not a number", async () => {
    getCurrentUserMock.mockResolvedValue(ADMIN);
    redirectMock.mockClear();

    await expect(
      adjustInventoryAction(formData({ variantId, locale: "es-MX", adjustment: "abc" })),
    ).rejects.toThrow(/NEXT_REDIRECT/);

    // The locale must survive the redirect: a Spanish operator should not be
    // bounced to /en by an error.
    expect(redirectMock).toHaveBeenCalledWith("/es-MX/admin/inventory?error=invalid_adjustment");
  });

  it("sends an unauthenticated caller to login instead of a 500", async () => {
    getCurrentUserMock.mockResolvedValue(null);
    redirectMock.mockClear();

    await expect(
      adjustInventoryAction(formData({ variantId, locale: "en", adjustment: "1" })),
    ).rejects.toThrow(/NEXT_REDIRECT/);

    expect(redirectMock).toHaveBeenCalledWith("/en/login");
  });
});

describe("ISS-170 C-02a: dashboard product creation produces sellable stock", () => {
  it("creates a product whose stock can actually be carted", async () => {
    getCurrentUserMock.mockResolvedValue(ADMIN);
    const slug = `sprint0-create-${stamp}`;
    const sku = `SKU-SPRINT0-CREATE-${stamp}`;

    await expect(
      createProductAction(
        formData({
          locale: "en",
          productTitle: "Sprint0 Created",
          productSlug: slug,
          productDescription: "created through the dashboard action",
          productVariantName: "Default",
          productSku: sku,
          productPrice: "2500",
          productCurrency: "USD",
          productInitialStock: "10",
        }),
      ),
    ).rejects.toThrow(/NEXT_REDIRECT/);

    const [created] = await db.select().from(products).where(eq(products.slug, slug));
    expect(created).toBeDefined();

    const [variant] = await db
      .select()
      .from(productVariants)
      .where(and(eq(productVariants.productId, created!.id), eq(productVariants.sku, sku)));
    expect(variant).toBeDefined();

    const [level] = await db
      .select()
      .from(inventoryLevels)
      .where(eq(inventoryLevels.variantId, variant!.id));

    // The regression: total was written, available was left at the 0 default.
    expect(level!.totalStock).toBe(10);
    expect(level!.availableStock).toBe(10);

    // And the consequence that made it a P0: checkout can reserve it. This is
    // the half that matters — asserting available_stock alone would pass on a
    // column write that checkout never consults.
    //
    // reserveStock returns void, so assert the movement it causes, not a return
    // value. (First draft of this test asserted `resolves.toBeDefined()` and
    // failed on undefined — the reservation had in fact succeeded.)
    const cartId = await cartService.getOrCreateGuestCart(`sprint0-${stamp}`);
    await cartService.addItem(cartId, { variantId: variant!.id, quantity: 2 });
    await inventoryService.reserveStock([{ variantId: variant!.id, quantity: 2 }]);

    const [afterReserve] = await db
      .select()
      .from(inventoryLevels)
      .where(eq(inventoryLevels.variantId, variant!.id));
    expect(afterReserve!.reservedStock).toBe(2);
    expect(afterReserve!.availableStock).toBe(8);

    // Cleanup the created product.
    await db.delete(inventoryLevels).where(eq(inventoryLevels.variantId, variant!.id));
    await db.delete(productVariants).where(eq(productVariants.id, variant!.id));
    await db.delete(products).where(eq(products.id, created!.id));
  });

  it("redirects on a duplicate slug instead of leaking a 500", async () => {
    getCurrentUserMock.mockResolvedValue(ADMIN);
    redirectMock.mockClear();

    await expect(
      createProductAction(
        formData({
          locale: "en",
          productTitle: "Duplicate",
          productSlug: `sprint0-stock-${stamp}`, // already exists (beforeAll)
          productSku: `SKU-SPRINT0-DUP-${stamp}`,
          productPrice: "100",
          productInitialStock: "1",
        }),
      ),
    ).rejects.toThrow(/NEXT_REDIRECT/);

    expect(redirectMock).toHaveBeenCalledWith("/en/admin/products/new?error=duplicate_slug");
  });

  it("rejects a non-numeric price rather than writing NaN", async () => {
    getCurrentUserMock.mockResolvedValue(ADMIN);
    redirectMock.mockClear();

    await expect(
      createProductAction(
        formData({
          locale: "en",
          productTitle: "Bad Price",
          productSlug: `sprint0-badprice-${stamp}`,
          productSku: `SKU-SPRINT0-BAD-${stamp}`,
          productPrice: "not-a-number",
          productInitialStock: "1",
        }),
      ),
    ).rejects.toThrow(/NEXT_REDIRECT/);

    expect(redirectMock).toHaveBeenCalledWith("/en/admin/products/new?error=invalid_input");

    const [leaked] = await db
      .select()
      .from(products)
      .where(eq(products.slug, `sprint0-badprice-${stamp}`));
    // Atomic: the transaction must leave nothing behind.
    expect(leaked).toBeUndefined();
  });
});

describe("ISS-170 DSH-AC-05: extended create fields", () => {
  it("persists category, type, attributes, metadata, images and options from the submitted form", async () => {
    getCurrentUserMock.mockResolvedValue(ADMIN);
    const slug = `sprint0-full-${stamp}`;
    const [category] = await db
      .insert(categories)
      .values({ name: "Sprint0 category", slug: `sprint0-cat-${stamp}` })
      .returning();
    try {
      await expect(
        createProductAction(
          formData({
            locale: "en",
            productTitle: "Complete product",
            productSlug: slug,
            productSku: `SKU-FULL-${stamp}`,
            productPrice: "1200",
            productInitialStock: "4",
            productType: "digital",
            categoryId: category!.id,
            productAttributes: JSON.stringify({ format: "pdf" }),
            metadata: JSON.stringify({ featured: true }),
            images: JSON.stringify([
              { url: "https://example.com/test.jpg", altText: "Test", sortOrder: 1 },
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
      ).rejects.toThrow(/NEXT_REDIRECT/);
      const [product] = await db.select().from(products).where(eq(products.slug, slug));
      expect(product).toMatchObject({
        categoryId: category!.id,
        productType: "digital",
        attributes: { format: "pdf" },
        metadata: { featured: true },
      });
      const [image] = await db
        .select()
        .from(productImages)
        .where(eq(productImages.productId, product!.id));
      expect(image).toMatchObject({
        url: "https://example.com/test.jpg",
        altText: "Test",
        sortOrder: 1,
      });
      const [option] = await db
        .select()
        .from(productOptions)
        .where(eq(productOptions.productId, product!.id));
      expect(option).toMatchObject({ name: "Size", type: "select", required: true });
      const [value] = await db
        .select()
        .from(productOptionValues)
        .where(eq(productOptionValues.optionId, option!.id));
      expect(value).toMatchObject({ value: "Small", priceDeltaInCents: 50 });
      const [variant] = await db
        .select()
        .from(productVariants)
        .where(eq(productVariants.productId, product!.id));
      const [stock] = await db
        .select()
        .from(inventoryLevels)
        .where(eq(inventoryLevels.variantId, variant!.id));
      expect(stock).toMatchObject({ totalStock: 4, availableStock: 4 });
    } finally {
      await db.delete(products).where(eq(products.slug, slug));
      await db.delete(categories).where(eq(categories.id, category!.id));
    }
  });
});
