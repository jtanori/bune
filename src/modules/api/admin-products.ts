import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/infrastructure/db/client";
import { productVariants, products } from "@/infrastructure/db/schema";
import { catalogService } from "@/modules/catalog/service";
import { CreateProductSchema } from "@/modules/catalog/types";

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

export const UpdateProductSchema = z.object({
  title: z.string().min(1).max(255).optional(),
  slug: z
    .string()
    .min(1)
    .max(255)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be kebab-case")
    .optional(),
  description: z.string().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  productType: z.enum(["physical", "digital", "booking"]).optional(),
  attributes: z.record(z.string()).optional(),
  isArchived: z.boolean().optional(),
  variants: z
    .array(
      z.object({
        id: z.string().uuid(),
        name: z.string().min(1).max(255).optional(),
        priceInCents: z.number().int().nonnegative().optional(),
        compareAtPriceInCents: z.number().int().nonnegative().nullable().optional(),
        currency: z.enum(["USD", "MXN", "EUR", "CAD"]).optional(),
        options: z.record(z.string()).optional(),
        isActive: z.boolean().optional(),
        weightGrams: z.number().int().nonnegative().nullable().optional(),
        dimensionsJson: z.record(z.number()).nullable().optional(),
      }),
    )
    .max(100)
    .optional(),
});

export type UpdateProductInput = z.infer<typeof UpdateProductSchema>;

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

export async function updateProductForAdmin(id: string, rawInput: unknown) {
  const input = UpdateProductSchema.parse(rawInput);
  const { variants, ...productFields } = input;

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(products)
      .set({ ...productFields, updatedAt: new Date() })
      .where(eq(products.id, id))
      .returning();

    if (!updated) return null;

    for (const variant of variants ?? []) {
      const { id: variantId, ...variantFields } = variant;
      await tx
        .update(productVariants)
        .set({ ...variantFields, updatedAt: new Date() })
        .where(and(eq(productVariants.id, variantId), eq(productVariants.productId, id)));
    }

    return updated;
  });
}

export function archiveProductForAdmin(id: string) {
  return catalogService.archiveProduct(id);
}
