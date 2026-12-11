import { z } from "zod";
import { inventoryService } from "@/modules/inventory/service";
import { StockBelowReservedError, StockOutOfRangeError } from "@/modules/inventory/types";
import { ApiError, handleApi, json, parseJsonBody } from "../../../../_lib/http";
import { requireApiUser, requireCapability } from "../../../../_lib/auth";

const AdjustSchema = z.object({
  adjustment: z.number().int().min(-1_000_000).max(1_000_000),
});

export const POST = handleApi<{ variantId: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  requireCapability(user, "inventory:manage");
  const { variantId } = await context.params;

  const input = await parseJsonBody(request, AdjustSchema);
  let updated;
  try {
    updated = await inventoryService.adjustStock(variantId, input.adjustment);
  } catch (error) {
    if (error instanceof StockBelowReservedError) {
      throw new ApiError(
        409,
        "stock_below_reserved",
        "The adjustment would drop stock below the reserved quantity",
      );
    }
    if (error instanceof StockOutOfRangeError) {
      throw new ApiError(
        409,
        "stock_out_of_range",
        "The adjustment would exceed the supported range",
      );
    }
    throw error;
  }
  if (!updated) {
    throw new ApiError(404, "inventory_not_found", `No inventory level for variant '${variantId}'`);
  }

  return json({
    data: {
      variantId: updated.variantId,
      totalStock: updated.totalStock,
      reservedStock: updated.reservedStock,
      availableStock: updated.availableStock,
    },
  });
});
