import {
  getAssignedOrderDetailForCollaborator,
  getOrderForAdmin,
} from "@/modules/api/admin-orders";
import { toCollaboratorOrderResponse, toOrderDetail } from "@/modules/api/projections";
import { ApiError, handleApi, json } from "../../../_lib/http";
import { requireApiUser, requireCapability } from "../../../_lib/auth";

export const GET = handleApi<{ orderNumber: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  const { orderNumber } = await context.params;

  if (user.role === "collaborator") {
    requireCapability(user, "orders:view_assigned");
    const detail = await getAssignedOrderDetailForCollaborator(user.id, orderNumber);
    if (!detail) {
      throw new ApiError(404, "order_not_found", `Order '${orderNumber}' not found`);
    }
    return json({
      data: {
        ...toCollaboratorOrderResponse(detail.summary),
        addresses: detail.addresses.map((address) => ({
          type: address.type,
          fullName: address.fullName,
          line1: address.line1,
          line2: address.line2,
          city: address.city,
          state: address.state,
          postalCode: address.postalCode,
          country: address.country,
        })),
        payments: detail.payments.map((payment) => ({
          provider: payment.provider,
          status: payment.status,
          currency: payment.currency,
          createdAt: payment.createdAt,
        })),
      },
    });
  }

  requireCapability(user, "orders:view_all");
  const order = await getOrderForAdmin(orderNumber);
  if (!order) {
    throw new ApiError(404, "order_not_found", `Order '${orderNumber}' not found`);
  }
  return json({ data: toOrderDetail(order, { includeMoney: true }) });
});
