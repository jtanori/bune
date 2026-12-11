import { db } from "@/infrastructure/db/client";
import { inventoryService } from "@/modules/inventory/service";
import { catalogService } from "../service";
import type { CreateProductInput, UpdateProductInput } from "../types";
import type { ProductPlan } from "./plan";

type CatalogTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface AppliedProductCounts {
  createdProducts: number;
  updatedProducts: number;
  skippedProducts: number;
  createdVariants: number;
  updatedVariants: number;
  deactivatedVariants: number;
  stockChanges: number;
}

export function emptyAppliedCounts(): AppliedProductCounts {
  return {
    createdProducts: 0,
    updatedProducts: 0,
    skippedProducts: 0,
    createdVariants: 0,
    updatedVariants: 0,
    deactivatedVariants: 0,
    stockChanges: 0,
  };
}

export function addAppliedCounts(
  left: AppliedProductCounts,
  right: AppliedProductCounts,
): AppliedProductCounts {
  return {
    createdProducts: left.createdProducts + right.createdProducts,
    updatedProducts: left.updatedProducts + right.updatedProducts,
    skippedProducts: left.skippedProducts + right.skippedProducts,
    createdVariants: left.createdVariants + right.createdVariants,
    updatedVariants: left.updatedVariants + right.updatedVariants,
    deactivatedVariants: left.deactivatedVariants + right.deactivatedVariants,
    stockChanges: left.stockChanges + right.stockChanges,
  };
}

/**
 * Applies one classified product inside the caller's transaction. The sync
 * import calls this in a loop; the background job calls it per item. It must
 * never start its own transaction.
 */
export async function applyProductPlan(
  plan: ProductPlan,
  tx: CatalogTransaction,
): Promise<AppliedProductCounts> {
  if (plan.action === "skip") {
    return { ...emptyAppliedCounts(), skippedProducts: 1 };
  }

  if (plan.action === "create") {
    const input = plan.input as CreateProductInput;
    await catalogService.createProduct(input, tx);
    return {
      ...emptyAppliedCounts(),
      createdProducts: 1,
      createdVariants: input.variants.length,
    };
  }

  if (!plan.productId) {
    throw new Error("An update import plan is missing its product id");
  }

  const input = plan.input as UpdateProductInput;
  await catalogService.updateProduct(plan.productId, input, tx);

  let stockChanges = 0;
  for (const entry of plan.stock) {
    if (!entry.variantId || entry.value === null || entry.mode === "none") continue;
    if (entry.mode === "set") {
      await inventoryService.setStock(entry.variantId, entry.value, tx);
    } else {
      await inventoryService.adjustStock(entry.variantId, entry.value, tx);
    }
    stockChanges += 1;
  }

  return {
    ...emptyAppliedCounts(),
    updatedProducts: 1,
    createdVariants: input.variants.filter((variant) => !variant.id).length,
    updatedVariants: input.variants.filter((variant) => Boolean(variant.id)).length,
    deactivatedVariants: plan.deactivateVariantIds.length,
    stockChanges,
  };
}
