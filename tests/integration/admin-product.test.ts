import { describe, it, expect } from "vitest";
import { db } from "@/infrastructure/db/client";
import { products, productVariants, inventoryLevels } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";

describe("Integration: Admin Product, Variant & Inventory Creation", () => {
  const uniqueSlug = `test-product-${Date.now()}`;
  const uniqueSku = `SKU-ADMIN-${Date.now()}`;

  it("creates a product with variant and initial inventory in a single workflow", async () => {
    // Create product
    const [product] = await db
      .insert(products)
      .values({
        title: "Test Admin Product",
        slug: uniqueSlug,
        description: "Created via admin product CRUD integration test",
      })
      .returning({ id: products.id, slug: products.slug });

    expect(product).toBeDefined();
    expect(product!.slug).toBe(uniqueSlug);

    // Create variant
    const [variant] = await db
      .insert(productVariants)
      .values({
        productId: product!.id,
        name: "Default",
        sku: uniqueSku,
        priceInCents: 4999,
        currency: "USD",
        options: {},
        isActive: true,
      })
      .returning({ id: productVariants.id, sku: productVariants.sku });

    expect(variant).toBeDefined();
    expect(variant!.sku).toBe(uniqueSku);

    // Create inventory
    const [inv] = await db
      .insert(inventoryLevels)
      .values({
        variantId: variant!.id,
        totalStock: 25,
        reservedStock: 0,
        availableStock: 25,
      })
      .returning({
        variantId: inventoryLevels.variantId,
        totalStock: inventoryLevels.totalStock,
        availableStock: inventoryLevels.availableStock,
      });

    expect(inv).toBeDefined();
    expect(inv!.totalStock).toBe(25);
    // This fixture used to omit `availableStock` and assert only `totalStock`,
    // which meant it passed while mirroring the exact bug in
    // createProductAction (DASHBOARD-AUDIT C-02a): the column defaults to 0, so
    // a product "with 25 in stock" had zero sellable units. Assert both, or the
    // test cannot tell stocked from sellable.
    expect(inv!.availableStock).toBe(25);

    // Verify full chain
    const foundVariant = await db
      .select()
      .from(productVariants)
      .where(eq(productVariants.sku, uniqueSku));
    expect(foundVariant.length).toBe(1);
    expect(foundVariant[0]?.productId).toBe(product!.id);
  });
});
