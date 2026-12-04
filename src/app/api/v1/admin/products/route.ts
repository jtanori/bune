import { catalogService } from "@/modules/catalog/service";
import { CreateProductSchema } from "@/modules/catalog/types";
import {
  AdminListProductsQuerySchema,
  createProductForAdmin,
  listProductsForAdmin,
} from "@/modules/api/admin-products";
import { toProductSummary } from "@/modules/api/projections";
import { handleApi, json, parseJsonBody } from "../../_lib/http";
import { requireApiUser, requireCapability } from "../../_lib/auth";

export const GET = handleApi(async (request) => {
  const user = await requireApiUser(request);
  requireCapability(user, "catalog:manage");

  const url = new URL(request.url);
  const query = AdminListProductsQuerySchema.parse(Object.fromEntries(url.searchParams));
  const products = await listProductsForAdmin(query);

  return json({
    data: products.map(toProductSummary),
    meta: { count: products.length, limit: query.limit ?? 50, offset: query.offset ?? 0 },
  });
});

export const POST = handleApi(async (request) => {
  const user = await requireApiUser(request);
  requireCapability(user, "catalog:manage");

  const input = await parseJsonBody(request, CreateProductSchema);
  const created = await createProductForAdmin(input);
  const full = await catalogService.getProductById(created.id);

  return json({ data: full ? toProductSummary(full) : { id: created.id } }, { status: 201 });
});
