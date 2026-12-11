import { DomainError } from "@/infrastructure/errors/domain-error";
import { eq, and, inArray, ilike, or, sql, type SQL } from "drizzle-orm";
import { db } from "../../infrastructure/db/client";
import {
  categories,
  products,
  productVariants,
  productImages,
  productOptions,
  productOptionValues,
  inventoryLevels,
} from "../../infrastructure/db/schema";
import {
  CreateProductInput,
  CreateProductSchema,
  UpdateProductInput,
  UpdateProductSchema,
  type OptionDefinition,
  type ProductOptionType,
} from "./types";

type CatalogTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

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
    /** Free-text match against title and slug (ISS-119 public/admin API). */
    search?: string;
    /** `physical` | `digital` | `booking` (ISS-119). */
    productType?: string;
    /** JSONB containment filter on public `products.attributes` (ISS-119). */
    attributes?: Record<string, string>;
    limit?: number;
    offset?: number;
  }) {
    const isArchived = options?.includeArchived ? undefined : false;
    const conditions: SQL[] = [];

    if (isArchived !== undefined) {
      conditions.push(eq(products.isArchived, isArchived));
    }
    if (options?.categoryId) {
      conditions.push(eq(products.categoryId, options.categoryId));
    }
    if (options?.productType) {
      conditions.push(eq(products.productType, options.productType));
    }
    if (options?.search) {
      const term = `%${options.search.trim()}%`;
      conditions.push(or(ilike(products.title, term), ilike(products.slug, term))!);
    }
    if (options?.attributes && Object.keys(options.attributes).length > 0) {
      conditions.push(sql`${products.attributes} @> ${JSON.stringify(options.attributes)}::jsonb`);
    }

    return db.query.products.findMany({
      where: and(...conditions),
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
        options: {
          orderBy: (o, { asc }) => [asc(o.sortOrder)],
          with: {
            values: {
              orderBy: (v, { asc }) => [asc(v.sortOrder)],
            },
          },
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
        options: {
          orderBy: (o, { asc }) => [asc(o.sortOrder)],
          with: {
            values: {
              orderBy: (v, { asc }) => [asc(v.sortOrder)],
            },
          },
        },
      },
    });

    return product ?? null;
  }

  /**
   * Loads the purchase-time customization definitions (ISS-115) for a
   * product, ordered for deterministic validation and rendering.
   */
  async loadOptionDefinitions(productId: string): Promise<OptionDefinition[]> {
    const options = await db.query.productOptions.findMany({
      where: (o, { eq }) => eq(o.productId, productId),
      orderBy: (o, { asc }) => [asc(o.sortOrder)],
      with: {
        values: {
          orderBy: (v, { asc }) => [asc(v.sortOrder)],
        },
      },
    });

    return options.map((option) => ({
      id: option.id,
      name: option.name,
      // The column is plain text (like products.product_type); the union is
      // enforced by CreateProductSchema at write time.
      type: option.type as ProductOptionType,
      required: option.required,
      values: option.values.map((value) => ({
        id: value.id,
        value: value.value,
        priceDeltaInCents: value.priceDeltaInCents,
      })),
    }));
  }

  async createProduct(rawInput: CreateProductInput, transaction?: CatalogTransaction) {
    const input = CreateProductSchema.parse(rawInput);
    if (transaction) return this.createProductInTransaction(input, transaction);
    return db.transaction((tx) => this.createProductInTransaction(input, tx));
  }

  private async createProductInTransaction(
    input: ReturnType<typeof CreateProductSchema.parse>,
    tx: CatalogTransaction,
  ) {
    const [product] = await tx
      .insert(products)
      .values({
        title: input.title,
        slug: input.slug,
        description: input.description,
        categoryId: input.categoryId,
        productType: input.productType,
        attributes: input.attributes,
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
          isActive: variantInput.isActive,
          compareAtPriceInCents: variantInput.compareAtPriceInCents ?? null,
          weightGrams: variantInput.weightGrams ?? null,
          dimensionsJson: variantInput.dimensionsJson ?? null,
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
        })),
      );
    }

    // Purchase-time customizations (ISS-115): options and their values are
    // created in the same transaction. Price deltas are stored only here —
    // purchase-time pricing resolves them server-side from these rows.
    for (const optionInput of input.options) {
      const [option] = await tx
        .insert(productOptions)
        .values({
          productId: product.id,
          name: optionInput.name,
          type: optionInput.type,
          required: optionInput.required,
          sortOrder: optionInput.sortOrder,
        })
        .returning();

      if (!option) throw new Error("Failed to create product option");

      if (optionInput.values.length > 0) {
        await tx.insert(productOptionValues).values(
          optionInput.values.map((value) => ({
            optionId: option.id,
            value: value.value,
            priceDeltaInCents: value.priceDeltaInCents,
            sortOrder: value.sortOrder,
          })),
        );
      }
    }

    return product;
  }

  /**
   * Admin product edit (ISS-117 DASH-P1-AC-03). Reconciles in one transaction:
   * updates product scalars, updates-or-inserts variants by id (never deletes —
   * deactivates via `isActive` so order/cart/booking references stay intact),
   * and updates-or-inserts customization options + values by id. Throws on
   * validation failure or a slug collision (the action maps these to a redirect).
   */
  async updateProduct(id: string, rawInput: UpdateProductInput, transaction?: CatalogTransaction) {
    const input = UpdateProductSchema.parse(rawInput);

    const execute = async (tx: CatalogTransaction) => {
      // Gallery upload/delete use the same per-product advisory lock. Take it
      // before the product row lock so all image writers share one lock order.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${id}, 0))`);

      const [existing] = await tx
        .select()
        .from(products)
        .where(eq(products.id, id))
        .for("update")
        .limit(1);
      if (!existing) throw new DomainError("not_found", "Product not found");

      const [product] = await tx
        .update(products)
        .set({
          title: input.title,
          slug: input.slug,
          ...(input.description !== undefined ? { description: input.description } : {}),
          productType: input.productType,
          // Import/update callers preserve the stored archive state by sending
          // it explicitly; an omitted value must not silently unarchive.
          isArchived: input.isArchived ?? existing.isArchived,
          attributes: input.attributes,
          metadata: input.metadata ?? existing.metadata,
          categoryId: input.categoryId ?? null,
          updatedAt: new Date(),
        })
        .where(eq(products.id, id))
        .returning();

      if (!product) throw new DomainError("not_found", "Product not found");

      // --- Variants: update existing (by id) or insert new -----------------
      const existingVariantIds = new Set<string>();
      for (const variantInput of input.variants) {
        if (variantInput.id) {
          existingVariantIds.add(variantInput.id);
          const updated = await tx
            .update(productVariants)
            .set({
              name: variantInput.name,
              sku: variantInput.sku,
              priceInCents: variantInput.priceInCents,
              currency: variantInput.currency,
              ...(variantInput.options !== undefined ? { options: variantInput.options } : {}),
              compareAtPriceInCents: variantInput.compareAtPriceInCents ?? null,
              weightGrams: variantInput.weightGrams ?? null,
              dimensionsJson: variantInput.dimensionsJson ?? null,
              isActive: variantInput.isActive,
              updatedAt: new Date(),
            })
            .where(and(eq(productVariants.id, variantInput.id), eq(productVariants.productId, id)))
            .returning({ id: productVariants.id });
          if (updated.length === 0) {
            throw new DomainError("not_found", "Variant not found on this product");
          }
        } else {
          const [variant] = await tx
            .insert(productVariants)
            .values({
              productId: id,
              name: variantInput.name,
              sku: variantInput.sku,
              priceInCents: variantInput.priceInCents,
              currency: variantInput.currency,
              compareAtPriceInCents: variantInput.compareAtPriceInCents ?? null,
              weightGrams: variantInput.weightGrams ?? null,
              dimensionsJson: variantInput.dimensionsJson ?? null,
              isActive: variantInput.isActive,
              options: variantInput.options ?? {},
            })
            .returning();
          if (variant) {
            // The omission pass must not deactivate the variant we just added.
            existingVariantIds.add(variant.id);
            await tx.insert(inventoryLevels).values({
              variantId: variant.id,
              totalStock: variantInput.initialStock,
              reservedStock: 0,
              availableStock: variantInput.initialStock,
            });
          }
        }
      }

      // --- Deactivate omitted existing variants (never delete) --------------
      // Variants referenced by order_items / cart_items / bookings must stay
      // addressable, so an admin removing a variant row from the edit form
      // deactivates it instead of deleting it.
      const existingRows = await tx
        .select({ id: productVariants.id, isActive: productVariants.isActive })
        .from(productVariants)
        .where(eq(productVariants.productId, id));
      const omittedVariantIds = existingRows
        .filter((row) => row.isActive && !existingVariantIds.has(row.id))
        .map((row) => row.id);
      if (omittedVariantIds.length > 0) {
        await tx
          .update(productVariants)
          .set({ isActive: false, updatedAt: new Date() })
          .where(inArray(productVariants.id, omittedVariantIds));
      }

      // --- Images: replace only when the caller supplied the field ---------
      // No foreign key references product_images, so replacing rows is safe.
      // Storage objects are intentionally left to the image lifecycle.
      if (input.images !== undefined) {
        await tx.delete(productImages).where(eq(productImages.productId, id));
        if (input.images.length > 0) {
          await tx.insert(productImages).values(
            input.images.map((img) => ({
              productId: id,
              url: img.url,
              altText: img.altText,
              sortOrder: img.sortOrder,
            })),
          );
        }
      }

      // --- Options + values: update existing (by id) or insert new ---------
      for (const optionInput of input.options) {
        let optionId = optionInput.id;
        if (optionId) {
          const updated = await tx
            .update(productOptions)
            .set({
              name: optionInput.name,
              type: optionInput.type,
              required: optionInput.required,
              sortOrder: optionInput.sortOrder,
              updatedAt: new Date(),
            })
            .where(and(eq(productOptions.id, optionId), eq(productOptions.productId, id)))
            .returning({ id: productOptions.id });
          if (updated.length === 0) {
            throw new DomainError("not_found", "Product option not found on this product");
          }
        } else {
          const [option] = await tx
            .insert(productOptions)
            .values({
              productId: id,
              name: optionInput.name,
              type: optionInput.type,
              required: optionInput.required,
              sortOrder: optionInput.sortOrder,
            })
            .returning();
          optionId = option?.id;
        }

        if (!optionId) continue;
        for (const valueInput of optionInput.values) {
          if (valueInput.id) {
            const updated = await tx
              .update(productOptionValues)
              .set({
                value: valueInput.value,
                priceDeltaInCents: valueInput.priceDeltaInCents,
                sortOrder: valueInput.sortOrder,
              })
              .where(
                and(
                  eq(productOptionValues.id, valueInput.id),
                  eq(productOptionValues.optionId, optionId),
                ),
              )
              .returning({ id: productOptionValues.id });
            if (updated.length === 0) {
              throw new DomainError("not_found", "Product option value not found on this option");
            }
          } else {
            await tx.insert(productOptionValues).values({
              optionId,
              value: valueInput.value,
              priceDeltaInCents: valueInput.priceDeltaInCents,
              sortOrder: valueInput.sortOrder,
            });
          }
        }
      }

      return product;
    };

    if (transaction) return execute(transaction);
    return db.transaction(execute);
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
