import { orderService } from "@/modules/orders/service";
import { canAccessOrder } from "@/modules/orders/authorization";
import { toOrderDetail } from "@/modules/api/projections";
import { ApiError, handleApi, json } from "../../../_lib/http";
import { requireApiUser } from "../../../_lib/auth";

export const GET = handleApi<{ orderNumber: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  const { orderNumber } = await context.params;

  const order = await orderService.getOrderByNumber(orderNumber);
  // 404 for both "missing" and "not yours" so order numbers cannot be probed.
  // The rule itself lives in modules/orders/authorization so the storefront
  // page cannot drift from this route (ISS-181). Note the API stays stricter
  // than the page on purpose: it requires a session, so staff and owner are
  // the only non-owner callers that pass.
  if (!order || !canAccessOrder(order, user).allowed) {
    throw new ApiError(404, "order_not_found", `Order '${orderNumber}' not found`);
  }

  return json({ data: toOrderDetail(order, { includeMoney: true }) });
});
