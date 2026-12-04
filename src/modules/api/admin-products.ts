import { z } from "zod";
import { catalogService } from "@/modules/catalog/service";
import {
  CreateProductSchema,
  UpdateProductSchema,
  type UpdateProductInput,
} from "@/modules/catalog/types";

export const AdminListProductsQuerySchema = z.object({
  search: z.string().trim().min(1).max(200).optional(),
  productType: z.string().trim().min(1).max(50).optional(),
  includeArchived: z
    .union([z.literal("true"), z.literal("false"), z.boolean()])
    .transform((value) => value === true || value === "true")
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export function listProductsForAdmin(options: z.infer<typeof AdminListProductsQuerySchema>) {
  return catalogService.listProducts({
    search: options.search,
    productType: options.productType,
    includeArchived: options.includeArchived ?? false,
    limit: options.limit,
    offset: options.offset,
  });
}

export function getProductForAdmin(id: string) {
  return catalogService.getProductById(id);
}

export function createProductForAdmin(rawInput: z.input<typeof CreateProductSchema>) {
  return catalogService.createProduct(rawInput);
}

/**
 * Delegates to the ISS-117 product edit service so the API and the admin UI
 * share the same variant/option reconciliation rules. The service throws
 * "Product not found"; the API error mapper turns that into a 404.
 */
export async function updateProductForAdmin(id: string, rawInput: unknown) {
  const input = UpdateProductSchema.parse(rawInput) as UpdateProductInput;
  return catalogService.updateProduct(id, input);
}

export function archiveProductForAdmin(id: string) {
  return catalogService.archiveProduct(id);
}
