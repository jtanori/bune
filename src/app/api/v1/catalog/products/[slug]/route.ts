import { catalogService } from "@/modules/catalog/service";
import { toProductDetail } from "@/modules/api/projections";
import { ApiError, handleApi, json } from "../../../_lib/http";

export const GET = handleApi<{ slug: string }>(async (_request, context) => {
  const { slug } = await context.params;
  const product = await catalogService.getProductBySlug(slug);
  if (!product) {
    throw new ApiError(404, "product_not_found", `Product '${slug}' not found`);
  }
  return json({ data: toProductDetail(product) });
});
