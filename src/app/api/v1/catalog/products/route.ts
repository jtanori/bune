import { z } from "zod";
import type { NextRequest } from "next/server";
import { catalogService } from "@/modules/catalog/service";
import { toProductSummary } from "@/modules/api/projections";
import { ApiError, handleApi, json } from "../../_lib/http";

const QuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  category: z.string().trim().max(255).optional(),
  productType: z.string().trim().max(50).optional(),
  attributes: z.string().max(2000).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const GET = handleApi(async (request: NextRequest) => {
  const url = new URL(request.url);
  const query = QuerySchema.parse(Object.fromEntries(url.searchParams));

  let categoryId: string | undefined;
  if (query.category) {
    const category = await catalogService.getCategoryBySlug(query.category);
    if (!category) {
      return json({
        data: [],
        meta: { limit: query.limit, offset: query.offset, count: 0 },
      });
    }
    categoryId = category.id;
  }

  let attributes: Record<string, string> | undefined;
  if (query.attributes) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(query.attributes);
    } catch {
      throw new ApiError(400, "invalid_attributes", "attributes must be a JSON object");
    }
    attributes = z.record(z.string(), z.string()).parse(parsed);
  }

  const products = await catalogService.listProducts({
    search: query.q,
    categoryId,
    productType: query.productType,
    attributes,
    limit: query.limit,
    offset: query.offset,
  });

  return json({
    data: products.map(toProductSummary),
    meta: { limit: query.limit, offset: query.offset, count: products.length },
  });
});
