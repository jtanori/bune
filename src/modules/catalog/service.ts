import { eq, and } from "drizzle-orm";
import { db } from "../../infrastructure/db/client";
import {
  categories,
  products,
  productVariants,
  productImages,
  inventoryLevels,
} from "../../infrastructure/db/schema";
import { CreateProductInput, CreateProductSchema } from "./types";

export class CatalogService {
  async listCategories() {
    return db
      .select()
      .from(categories)
      .where(eq(categories.isActive, true))
      .orderBy(categories.sortOrder);
  }

  async getCategoryBySlug(slug: string) {
    const [category] = await db
      .select()
      .from(categories)
      .where(and(eq(categories.slug, slug), eq(categories.isActive, true)))
      .limit(1);
    return category ?? null;
  }

  async listProducts(options?: {
    categoryId?: string;
    includeArchived?: boolean;
    limit?: number;
    offset?: number;
  }) {
    const isArchived = options?.includeArchived ? undefined : false;

    return db.query.products.findMany({
      where: (p, { eq, and }) =>
        and(
          isArchived !== undefined ? eq(p.isArchived, isArchived) : undefined,
          options?.categoryId ? eq(p.categoryId, options.categoryId) : undefined
        ),
      with: {
        category: true,
        variants: {
          where: (v, { eq }) => eq(v.isActive, true),
          with: { inventoryLevel: true },
        },
        images: {
          orderBy: (img, { asc }) => [asc(img.sortOrder)],
        },
      },
      limit: options?.limit ?? 50,
      offset: options?.offset ?? 0,
    });
  }

  async getProductBySlug(slug: string) {
    const product = await db.query.products.findFirst({
      where: (p, { eq, and }) => and(eq(p.slug, slug), eq(p.isArchived, false)),
      with: {
        category: true,
        variants: {
          where: (v, { eq }) => eq(v.isActive, true),
          with: { inventoryLevel: true },
        },
        images: {
          orderBy: (img, { asc }) => [asc(img.sortOrder)],
        },
      },
    });

    return product ?? null;
  }

  async getProductById(id: string) {
    const product = await db.query.products.findFirst({
      where: (p, { eq }) => eq(p.id, id),
      with: {
        category: true,
        variants: {
          with: { inventoryLevel: true },
        },
        images: true,
      },
    });

    return product ?? null;
  }

  async createProduct(rawInput: CreateProductInput) {
    const input = CreateProductSchema.parse(rawInput);

    return db.transaction(async (tx) => {
      const [product] = await tx
        .insert(products)
        .values({
          title: input.title,
          slug: input.slug,
          description: input.description,
          categoryId: input.categoryId,
          metadata: input.metadata,
        })
        .returning();

      if (!product) throw new Error("Failed to create product");

      for (const variantInput of input.variants) {
        const [variant] = await tx
          .insert(productVariants)
          .values({
            productId: product.id,
            sku: variantInput.sku,
            name: variantInput.name,
            priceInCents: variantInput.priceInCents,
            currency: variantInput.currency,
            options: variantInput.options,
          })
            .returning();

        if (!variant) throw new Error("Failed to create variant");

        await tx.insert(inventoryLevels).values({
          variantId: variant.id,
          totalStock: variantInput.initialStock,
          reservedStock: 0,
          availableStock: variantInput.initialStock,
        });
      }

      if (input.images && input.images.length > 0) {
        await tx.insert(productImages).values(
          input.images.map((img) => ({
            productId: product.id,
            url: img.url,
            altText: img.altText,
            sortOrder: img.sortOrder,
          }))
        );
      }

      return product;
    });
  }

  async archiveProduct(id: string) {
    const [updated] = await db
      .update(products)
      .set({ isArchived: true, updatedAt: new Date() })
      .where(eq(products.id, id))
      .returning();
    return updated ?? null;
  }
}

export const catalogService = new CatalogService();
