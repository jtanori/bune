import { orderService } from "@/modules/orders/service";
import { toOrderDetail } from "@/modules/api/projections";
import { ApiError, handleApi, json } from "../../../_lib/http";
import { requireApiUser } from "../../../_lib/auth";

export const GET = handleApi<{ orderNumber: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  const { orderNumber } = await context.params;

  const order = await orderService.getOrderByNumber(orderNumber);
  // 404 for both "missing" and "not yours" so order numbers cannot be probed.
  if (!order || order.userId !== user.id) {
    throw new ApiError(404, "order_not_found", `Order '${orderNumber}' not found`);
  }

  return json({ data: toOrderDetail(order, { includeMoney: true }) });
});
