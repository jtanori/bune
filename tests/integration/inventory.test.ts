import { describe, it, expect, beforeAll } from "vitest";
import { catalogService } from "../../src/modules/catalog/service";
import { inventoryService } from "../../src/modules/inventory/service";
import { InsufficientStockError } from "../../src/modules/inventory/types";

describe("Integration: Concurrency-Safe Inventory Engine", () => {
  let testVariantId: string;

  beforeAll(async () => {
    const prod = await catalogService.createProduct({
      title: `Inventory Test Product ${Date.now()}`,
      slug: `inv-test-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      variants: [
        {
          name: "Standard",
          sku: `SKU-INV-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          priceInCents: 5000,
          currency: "USD",
          initialStock: 50,
        },
      ],
    });
    const full = await catalogService.getProductById(prod.id);
    if (!full || !full.variants[0]) {
      throw new Error("Failed to create isolated test product variant");
    }
    testVariantId = full.variants[0].id;
  });

  it("atomically reserves stock, moving available to reserved", async () => {
    const initial = await inventoryService.getStock(testVariantId);
    expect(initial).toBeDefined();
    if (!initial) throw new Error("Stock level not found");
    const initialAvailable = initial.availableStock;
    const initialReserved = initial.reservedStock;

    // Reserve 5 units
    await inventoryService.reserveStock([{ variantId: testVariantId, quantity: 5 }]);

    const afterReserve = await inventoryService.getStock(testVariantId);
    expect(afterReserve?.availableStock).toBe(initialAvailable - 5);
    expect(afterReserve?.reservedStock).toBe(initialReserved + 5);

    // Release 5 units
    await inventoryService.releaseReservation([{ variantId: testVariantId, quantity: 5 }]);

    const afterRelease = await inventoryService.getStock(testVariantId);
    expect(afterRelease?.availableStock).toBe(initialAvailable);
    expect(afterRelease?.reservedStock).toBe(initialReserved);
  });

  it("rejects reservations exceeding available stock", async () => {
    const current = await inventoryService.getStock(testVariantId);
    expect(current).toBeDefined();
    if (!current) throw new Error("Stock level not found");
    const excessiveQty = current.availableStock + 1000;

    await expect(
      inventoryService.reserveStock([{ variantId: testVariantId, quantity: excessiveQty }])
    ).rejects.toThrowError(InsufficientStockError);
  });

  it("commits stock upon purchase, reducing total and reserved stock", async () => {
    await inventoryService.reserveStock([{ variantId: testVariantId, quantity: 2 }]);

    const beforeCommit = await inventoryService.getStock(testVariantId);
    expect(beforeCommit).toBeDefined();
    if (!beforeCommit) throw new Error("Stock level not found");
    const totalBefore = beforeCommit.totalStock;
    const reservedBefore = beforeCommit.reservedStock;

    await inventoryService.commitStock([{ variantId: testVariantId, quantity: 2 }]);

    const afterCommit = await inventoryService.getStock(testVariantId);
    expect(afterCommit?.totalStock).toBe(totalBefore - 2);
    expect(afterCommit?.reservedStock).toBe(reservedBefore - 2);
  });
});
