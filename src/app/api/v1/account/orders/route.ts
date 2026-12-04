import { orderService } from "@/modules/orders/service";
import { toOrderSummary } from "@/modules/api/projections";
import { handleApi, json } from "../../_lib/http";
import { requireApiUser } from "../../_lib/auth";

export const GET = handleApi(async (request) => {
  const user = await requireApiUser(request);
  const orders = await orderService.listUserOrders(user.id);

  return json({
    data: orders.map((order) => toOrderSummary(order, { includeMoney: true })),
    meta: { count: orders.length },
  });
});
