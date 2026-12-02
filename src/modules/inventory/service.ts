import { eq, inArray, sql } from "drizzle-orm";
import { db, DrizzleTx } from "../../infrastructure/db/client";
import { inventoryLevels } from "../../infrastructure/db/schema";
import { InsufficientStockError, InventoryReservationItem } from "./types";

export class InventoryService {
  async getStock(variantId: string, tx?: DrizzleTx) {
    const client = tx ?? db;
    const [level] = await client
      .select()
      .from(inventoryLevels)
      .where(eq(inventoryLevels.variantId, variantId))
      .limit(1);

    return level ?? null;
  }

  /**
   * Reserves stock atomically using PostgreSQL SELECT ... FOR UPDATE row locks.
   * Sorts variant IDs deterministically to prevent relational deadlocks.
   */
  async reserveStock(items: InventoryReservationItem[], tx?: DrizzleTx) {
    if (items.length === 0) return;

    // Deduplicate and aggregate quantities
    const aggregated = new Map<string, number>();
    for (const item of items) {
      if (item.quantity <= 0) continue;
      const current = aggregated.get(item.variantId) ?? 0;
      aggregated.set(item.variantId, current + item.quantity);
    }

    if (aggregated.size === 0) return;

    // Sort variant IDs deterministically to prevent deadlock
    const sortedVariantIds = Array.from(aggregated.keys()).sort();

    const executeReservation = async (transaction: DrizzleTx) => {
      // Lock all matching inventory level rows
      const lockedRows = await transaction
        .select()
        .from(inventoryLevels)
        .where(inArray(inventoryLevels.variantId, sortedVariantIds))
        .for("update");

      const rowMap = new Map(lockedRows.map((r) => [r.variantId, r]));

      // Verify availability across all requested items
      for (const variantId of sortedVariantIds) {
        const required = aggregated.get(variantId)!;
        const row = rowMap.get(variantId);
        const available = row ? row.availableStock : 0;

        if (!row || available < required) {
          throw new InsufficientStockError(variantId, required, available);
        }
      }

      // Apply reservation: transfer availableStock -> reservedStock
      for (const variantId of sortedVariantIds) {
        const quantity = aggregated.get(variantId)!;
        await transaction
          .update(inventoryLevels)
          .set({
            availableStock: sql`${inventoryLevels.availableStock} - ${quantity}`,
            reservedStock: sql`${inventoryLevels.reservedStock} + ${quantity}`,
            updatedAt: new Date(),
          })
          .where(eq(inventoryLevels.variantId, variantId));
      }
    };

    if (tx) {
      await executeReservation(tx);
    } else {
      await db.transaction(async (innerTx) => {
        await executeReservation(innerTx);
      });
    }
  }

  /**
   * Releases previously held stock reservation back to available inventory.
   */
  async releaseReservation(items: InventoryReservationItem[], tx?: DrizzleTx) {
    if (items.length === 0) return;

    const executeRelease = async (transaction: DrizzleTx) => {
      for (const item of items) {
        if (item.quantity <= 0) continue;
        await transaction
          .update(inventoryLevels)
          .set({
            availableStock: sql`${inventoryLevels.availableStock} + ${item.quantity}`,
            reservedStock: sql`GREATEST(0, ${inventoryLevels.reservedStock} - ${item.quantity})`,
            updatedAt: new Date(),
          })
          .where(eq(inventoryLevels.variantId, item.variantId));
      }
    };

    if (tx) {
      await executeRelease(tx);
    } else {
      await db.transaction(async (innerTx) => {
        await executeRelease(innerTx);
      });
    }
  }

  /**
   * Commits reserved stock upon completed payment, reducing total and reserved stock.
   */
  async commitStock(items: InventoryReservationItem[], tx?: DrizzleTx) {
    if (items.length === 0) return;

    const executeCommit = async (transaction: DrizzleTx) => {
      for (const item of items) {
        if (item.quantity <= 0) continue;
        await transaction
          .update(inventoryLevels)
          .set({
            totalStock: sql`GREATEST(0, ${inventoryLevels.totalStock} - ${item.quantity})`,
            reservedStock: sql`GREATEST(0, ${inventoryLevels.reservedStock} - ${item.quantity})`,
            updatedAt: new Date(),
          })
          .where(eq(inventoryLevels.variantId, item.variantId));
      }
    };

    if (tx) {
      await executeCommit(tx);
    } else {
      await db.transaction(async (innerTx) => {
        await executeCommit(innerTx);
      });
    }
  }

  /**
   * Directly adjusts total inventory (e.g. for restocking or manual reconciliation).
   */
  async adjustStock(variantId: string, adjustment: number, tx?: DrizzleTx) {
    const client = tx ?? db;
    const [updated] = await client
      .update(inventoryLevels)
      .set({
        totalStock: sql`GREATEST(0, ${inventoryLevels.totalStock} + ${adjustment})`,
        availableStock: sql`GREATEST(0, ${inventoryLevels.availableStock} + ${adjustment})`,
        updatedAt: new Date(),
      })
      .where(eq(inventoryLevels.variantId, variantId))
      .returning();

    return updated ?? null;
  }
}

export const inventoryService = new InventoryService();
