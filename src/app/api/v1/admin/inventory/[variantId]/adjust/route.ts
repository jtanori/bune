import { z } from "zod";
import { inventoryService } from "@/modules/inventory/service";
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
  const updated = await inventoryService.adjustStock(variantId, input.adjustment);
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
