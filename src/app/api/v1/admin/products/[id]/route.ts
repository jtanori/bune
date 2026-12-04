import { catalogService } from "@/modules/catalog/service";
import {
  archiveProductForAdmin,
  getProductForAdmin,
  updateProductForAdmin,
} from "@/modules/api/admin-products";
import { toProductDetail } from "@/modules/api/projections";
import { ApiError, handleApi, json, parseJsonBody } from "../../../_lib/http";
import { requireApiUser, requireCapability } from "../../../_lib/auth";

export const GET = handleApi<{ id: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  requireCapability(user, "catalog:manage");
  const { id } = await context.params;

  const product = await getProductForAdmin(id);
  if (!product) {
    throw new ApiError(404, "product_not_found", `Product '${id}' not found`);
  }
  return json({ data: toProductDetail(product) });
});

export const PATCH = handleApi<{ id: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  requireCapability(user, "catalog:manage");
  const { id } = await context.params;

  const updated = await updateProductForAdmin(id, await request.json());
  if (!updated) {
    throw new ApiError(404, "product_not_found", `Product '${id}' not found`);
  }

  const full = await catalogService.getProductById(id);
  return json({ data: full ? toProductDetail(full) : { id } });
});

export const DELETE = handleApi<{ id: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  requireCapability(user, "catalog:manage");
  const { id } = await context.params;

  const archived = await archiveProductForAdmin(id);
  if (!archived) {
    throw new ApiError(404, "product_not_found", `Product '${id}' not found`);
  }

  return json({ data: { id, archived: true } });
});
