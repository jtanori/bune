import { collaboratorService } from "@/modules/collaborators/service";
import { getOrderForAdmin } from "@/modules/api/admin-orders";
import { toOrderSummary } from "@/modules/api/projections";
import { can } from "@/modules/auth/permissions";
import { ApiError, handleApi, json } from "../../../../_lib/http";
import { requireApiUser, requireCapability } from "../../../../_lib/auth";

export const POST = handleApi<{ orderNumber: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  requireCapability(user, "orders:update_assigned");
  const { orderNumber } = await context.params;

  const order = await getOrderForAdmin(orderNumber);
  if (!order) {
    throw new ApiError(404, "order_not_found", `Order '${orderNumber}' not found`);
  }

  const updated = await collaboratorService.updateAssignedOrderStatus(user, order.id, "cancelled");

  return json({ data: toOrderSummary(updated, { includeMoney: can(user.role, "orders:view_all") }) });
});
