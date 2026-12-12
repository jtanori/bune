import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Database, DrizzleTx } from "@/infrastructure/db/client";
import {
  inventoryLevels,
  productImages,
  products,
  productVariants,
} from "@/infrastructure/db/schema";

/**
 * The correlated display-variant subquery. `inventory_levels` is keyed by
 * `variant_id`, so the inner left join yields at most one inventory row.
 *
 * A correlated subquery rather than `DISTINCT ON` over the whole table: the default
 * catalog sort can probe only the page it needs. Price and savings sorts
 * must inspect the display variant before limiting.
 */
export function displayVariantLateral(db: Database | DrizzleTx) {
  return db
    .select({
      productId: productVariants.productId,
      isActive: productVariants.isActive,
      priceInCents: productVariants.priceInCents,
      compareAtPriceInCents: productVariants.compareAtPriceInCents,
      currency: productVariants.currency,
      availableStock: sql<number>`coalesce(${inventoryLevels.availableStock}, 0)`.as(
        "available_stock",
      ),
    })
    .from(productVariants)
    .leftJoin(inventoryLevels, eq(inventoryLevels.variantId, productVariants.id))
    .where(eq(productVariants.productId, products.id))
    .orderBy(
      desc(productVariants.isActive),
      asc(productVariants.createdAt),
      asc(productVariants.id),
    )
    .limit(1)
    .as("display_variant");
}

/** The first owned upload, never a legacy redirect or a storage key in client data. */
export function productCoverLateral(db: Database) {
  return db
    .select({ id: productImages.id, alt: productImages.altText })
    .from(productImages)
    .where(
      and(
        eq(productImages.productId, products.id),
        sql`${productImages.url} like ('products/' || ${products.id} || '/%')`,
      ),
    )
    .orderBy(asc(productImages.sortOrder), asc(productImages.id))
    .limit(1)
    .as("cover");
}
