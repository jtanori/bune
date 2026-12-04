import { z } from "zod";
import { catalogService } from "@/modules/catalog/service";
import {
  buildMarketingPrompts,
  type ProductPromptInput,
  type PromptLocale,
} from "@/modules/catalog/marketing-prompts";
import { ApiError, handleApi, json } from "../../../../_lib/http";
import { requireApiUser, requireCapability } from "../../../../_lib/auth";

const QuerySchema = z.object({
  locale: z.enum(["en", "es-MX"]).default("en"),
});

function toPromptInput(
  product: NonNullable<Awaited<ReturnType<typeof catalogService.getProductById>>>
): ProductPromptInput {
  return {
    title: product.title,
    description: product.description,
    attributes: product.attributes,
    productType: product.productType,
    variants: product.variants.map((variant) => ({
      name: variant.name,
      priceInCents: variant.priceInCents,
      compareAtPriceInCents: variant.compareAtPriceInCents,
      currency: variant.currency,
    })),
    customOptions: (product.options ?? []).map((option) => ({
      name: option.name,
      type: option.type as "select" | "text" | "checkbox",
      values: (option.values ?? []).map((value) => value.value),
    })),
  };
}

/**
 * Deterministic marketing prompt drafts for one product (ISS-116 contract).
 * Admin-only; no persistence and no LLM call.
 */
export const POST = handleApi<{ id: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  requireCapability(user, "catalog:manage");
  const { id } = await context.params;

  const url = new URL(request.url);
  const query = QuerySchema.parse(Object.fromEntries(url.searchParams));

  const product = await catalogService.getProductById(id);
  if (!product) {
    throw new ApiError(404, "product_not_found", `Product '${id}' not found`);
  }

  const drafts = buildMarketingPrompts(toPromptInput(product), query.locale as PromptLocale);
  return json({ data: { productId: id, locale: query.locale, drafts } });
});
