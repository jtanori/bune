import { z } from "zod";
import { collaboratorService } from "@/modules/collaborators/service";
import { listOrdersForAdmin, type AdminOrderListOptions } from "@/modules/api/admin-orders";
import { toCollaboratorOrderResponse, toOrderSummary } from "@/modules/api/projections";
import { handleApi, json } from "../../_lib/http";
import { requireApiUser, requireCapability } from "../../_lib/auth";

const QuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  status: z.string().trim().max(50).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const GET = handleApi(async (request) => {
  const user = await requireApiUser(request);
  const url = new URL(request.url);
  const query = QuerySchema.parse(Object.fromEntries(url.searchParams));

  if (user.role === "collaborator") {
    requireCapability(user, "orders:view_assigned");
    const orders = await collaboratorService.getAssignedOrdersForCollaborator(user.id);
    const filtered = orders.filter((order) => {
      if (query.status && order.status !== query.status) return false;
      if (query.search) {
        const term = query.search.toLowerCase();
        return (
          order.orderNumber.toLowerCase().includes(term) ||
          order.customerName.toLowerCase().includes(term)
        );
      }
      return true;
    });
    const offset = query.offset ?? 0;
    const limit = query.limit ?? 50;
    const page = filtered.slice(offset, offset + limit);
    return json({
      data: page.map(toCollaboratorOrderResponse),
      meta: { count: filtered.length, limit, offset, revenueVisible: false },
    });
  }

  requireCapability(user, "orders:view_all");
  const options: AdminOrderListOptions = {
    search: query.search,
    status: query.status,
    limit: query.limit,
    offset: query.offset,
  };
  const orders = await listOrdersForAdmin(options);

  return json({
    data: orders.map((order) => toOrderSummary(order, { includeMoney: true })),
    meta: {
      count: orders.length,
      limit: query.limit ?? 50,
      offset: query.offset ?? 0,
      revenueVisible: true,
    },
  });
});
