import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { runMigrations } from "../../src/infrastructure/db/migrate";
import { runSeeds } from "../../src/infrastructure/db/seed";
import { catalogService } from "../../src/modules/catalog/service";
import { inventoryService } from "../../src/modules/inventory/service";
import { StockBelowReservedError } from "../../src/modules/inventory/types";
import { db } from "../../src/infrastructure/db/client";
import { inventoryLevels } from "../../src/infrastructure/db/schema";

describe("Integration: inventory stock safety (ISS-213a)", () => {
  beforeAll(async () => {
    await runMigrations();
    await runSeeds();
  });

  it("locks set/adjust writes and refuses to drop below reserved stock", async () => {
    const suffix = Date.now();
    const product = await catalogService.createProduct({
      title: `Stock safety ${suffix}`,
      slug: `stock-safety-${suffix}`,
      variants: [
        {
          name: "One",
          sku: `STOCK-SAFETY-${suffix}`,
          priceInCents: 1000,
          currency: "USD",
          options: {},
          initialStock: 10,
        },
      ],
    });
    const variant = (await catalogService.getProductById(product.id))!.variants[0]!;

    await inventoryService.reserveStock([{ variantId: variant.id, quantity: 4 }]);

    const setAtReserved = await inventoryService.setStock(variant.id, 4);
    expect(setAtReserved).toMatchObject({ totalStock: 4, reservedStock: 4, availableStock: 0 });

    await expect(inventoryService.setStock(variant.id, 3)).rejects.toBeInstanceOf(
      StockBelowReservedError,
    );
    await expect(inventoryService.adjustStock(variant.id, -1)).rejects.toBeInstanceOf(
      StockBelowReservedError,
    );

    const adjusted = await inventoryService.adjustStock(variant.id, 2);
    expect(adjusted).toMatchObject({ totalStock: 6, reservedStock: 4, availableStock: 2 });

    await inventoryService.releaseReservation([{ variantId: variant.id, quantity: 4 }]);
    const released = await inventoryService.getStock(variant.id);
    expect(released).toMatchObject({ totalStock: 6, reservedStock: 0, availableStock: 6 });

    await expect(inventoryService.adjustStock(variant.id, -10)).rejects.toBeInstanceOf(
      StockBelowReservedError,
    );
    const zero = await inventoryService.setStock(variant.id, 0);
    expect(zero).toMatchObject({ totalStock: 0, reservedStock: 0, availableStock: 0 });

    const [persisted] = await db
      .select()
      .from(inventoryLevels)
      .where(eq(inventoryLevels.variantId, variant.id));
    expect(persisted).toMatchObject({ totalStock: 0, reservedStock: 0, availableStock: 0 });
  });
});
