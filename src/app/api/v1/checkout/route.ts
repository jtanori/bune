import { ApiCheckoutSchema, createCheckoutSession } from "@/modules/checkout/service";
import { toOrderSummary } from "@/modules/api/projections";
import { orderService } from "@/modules/orders/service";
import { ApiError, getBaseUrl, handleApi, json, parseJsonBody } from "../_lib/http";
import { resolveApiUser } from "../_lib/auth";
import { resolveCartId, cartResponseHeaders } from "../_lib/cart";

export const POST = handleApi(async (request) => {
  const user = await resolveApiUser(request);
  const cartId = await resolveCartId(request, user, { create: false });
  if (!cartId) {
    throw new ApiError(400, "cart_required", "Send X-Cart-Id or authenticate with a cart");
  }

  const input = await parseJsonBody(request, ApiCheckoutSchema);
  if (!user && !input.guestEmail) {
    throw new ApiError(
      400,
      "email_required",
      "guestEmail is required for unauthenticated checkout",
    );
  }

  const result = await createCheckoutSession({
    ...input,
    cartId,
    userId: user?.id,
    baseUrl: getBaseUrl(request),
  });

  const order = await orderService.getOrderByNumber(result.orderNumber);

  return json(
    {
      data: {
        orderNumber: result.orderNumber,
        redirectUrl: result.redirectUrl,
        paymentStatus: result.paymentStatus,
        provider: result.provider,
        order: order ? toOrderSummary(order, { includeMoney: true }) : null,
      },
    },
    { headers: cartResponseHeaders(cartId) },
  );
});
