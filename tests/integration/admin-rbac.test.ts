import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/infrastructure/db/client";
import { products, productVariants, inventoryLevels } from "@/infrastructure/db/schema";
import { eq, inArray } from "drizzle-orm";
import { catalogService } from "@/modules/catalog/service";

/**
 * ISS-117 DASH-P1-AC-01 + ISS-116 PRMPT-AC-04: the product-update server
 * actions enforce `catalog:manage` server-side. A collaborator (or anonymous
 * visitor) calling them directly must be rejected before any DB mutation.
 *
 * The session is mocked at the auth-service boundary (same pattern as
 * tests/integration/auth-mfa.test.ts mocking next/headers) so we can exercise
 * the guard for each role without forging cookies.
 */
const { getCurrentUserMock } = vi.hoisted(() => ({
  getCurrentUserMock: vi.fn(),
}));

vi.mock("@/modules/auth/service", () => ({
  getCurrentUser: getCurrentUserMock,
}));

// Imported after the mock is registered.
import { updateProductAction, archiveProductAction } from "@/app/actions/admin";

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

describe("Integration: admin product action RBAC (ISS-117 / ISS-116)", () => {
  afterAll(() => {
    getCurrentUserMock.mockReset();
  });

  it("rejects a collaborator calling updateProductAction", async () => {
    getCurrentUserMock.mockResolvedValue({
      id: "00000000-0000-0000-0000-000000000001",
      email: "collab@example.com",
      role: "collaborator",
    });

    await expect(
      updateProductAction(
        formData({
          productId: "00000000-0000-0000-0000-000000000002",
          locale: "en",
          title: "Hijacked",
          slug: "hijacked",
          variants: "[]",
        }),
      ),
    ).rejects.toThrow(/Forbidden: catalog:manage required/);
  });

  it("rejects a collaborator calling archiveProductAction", async () => {
    getCurrentUserMock.mockResolvedValue({
      id: "00000000-0000-0000-0000-000000000001",
      email: "collab@example.com",
      role: "collaborator",
    });

    await expect(
      archiveProductAction(formData({ productId: "some-id", locale: "en" })),
    ).rejects.toThrow(/Forbidden: catalog:manage required/);
  });

  it("rejects an anonymous caller", async () => {
    getCurrentUserMock.mockResolvedValue(null);

    await expect(
      updateProductAction(
        formData({ productId: "x", locale: "en", title: "t", slug: "t", variants: "[]" }),
      ),
    ).rejects.toThrow(/Forbidden: catalog:manage required/);
  });
});

describe("Integration: catalog update flow on a real DB (ISS-117 DASH-P1-AC-03)", () => {
  const slug = `rbac-update-test-${Date.now()}`;
  let productId: string;

  afterAll(async () => {
    if (productId) {
      const variants = await db
        .select({ id: productVariants.id })
        .from(productVariants)
        .where(eq(productVariants.productId, productId));
      if (variants.length > 0) {
        await db
          .delete(inventoryLevels)
          .where(inArray(inventoryLevels.variantId, variants.map((v) => v.id)));
        await db.delete(productVariants).where(eq(productVariants.productId, productId));
      }
      await db.delete(products).where(eq(products.id, productId));
    }
  });

  it("updates scalars and deactivates (never deletes) variants", async () => {
    const created = await catalogService.createProduct({
      title: "RBAC Update Fixture",
      slug,
      description: "Created by the RBAC/update integration fixture",
      variants: [
        {
          name: "Standard",
          sku: `SKU-UPD-${Date.now()}-A`,
          priceInCents: 5000,
          currency: "USD",
          initialStock: 10,
        },
        {
          name: "Deluxe",
          sku: `SKU-UPD-${Date.now()}-B`,
          priceInCents: 7500,
          currency: "USD",
          initialStock: 5,
        },
      ],
    });
    productId = created.id;

    const before = await db
      .select()
      .from(productVariants)
      .where(eq(productVariants.productId, productId));
    expect(before).toHaveLength(2);

    await catalogService.updateProduct(productId, {
      title: "RBAC Update Fixture v2",
      slug,
      description: "Edited by the admin product edit screen",
      productType: "physical",
      isArchived: false,
      attributes: { Material: "Cotton" },
      categoryId: null,
      variants: [
        // Existing variant (by id) — price updated, kept active.
        {
          id: before[0]!.id,
          name: "Standard",
          sku: before[0]!.sku,
          priceInCents: 5500,
          currency: "USD",
          compareAtPriceInCents: null,
          weightGrams: null,
          dimensionsJson: null,
          isActive: true,
          initialStock: 0,
        },
        // Omitted variant must be deactivated, NOT deleted (order_items refs).
      ],
      options: [],
    });

    const after = await db
      .select()
      .from(productVariants)
      .where(eq(productVariants.productId, productId));
    // Never deleted: both variants still exist.
    expect(after).toHaveLength(2);

    const updated = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);
    expect(updated[0]?.title).toBe("RBAC Update Fixture v2");
    expect(updated[0]?.attributes).toEqual({ Material: "Cotton" });

    const std = after.find((v) => v.id === before[0]!.id);
    const deluxe = after.find((v) => v.id === before[1]!.id);
    expect(std?.priceInCents).toBe(5500);
    expect(deluxe?.isActive).toBe(false); // deactivated, not deleted
  });
});
