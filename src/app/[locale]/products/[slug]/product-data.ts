import { eq, inArray } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import {
  products,
  productVariants,
  inventoryLevels,
  productImages,
  productOptions,
  productOptionValues,
} from "@/infrastructure/db/schema";

/** Route-owned PDP reads. Presentation and client state stay in components. */
export async function loadProductPageData(slug: string) {
  const [product] = await db.select().from(products).where(eq(products.slug, slug)).limit(1);
  if (!product || product.isArchived) return null;

  const rawVariants = await db
    .select()
    .from(productVariants)
    .where(eq(productVariants.productId, product.id));

  const enrichedVariants = await Promise.all(
    rawVariants.map(async (variant) => {
      const [inventory] = await db
        .select()
        .from(inventoryLevels)
        .where(eq(inventoryLevels.variantId, variant.id))
        .limit(1);

      return {
        id: variant.id,
        name: variant.name,
        sku: variant.sku,
        priceInCents: variant.priceInCents,
        // ISS-113: display-only sale price; checkout always charges priceInCents.
        compareAtPriceInCents: variant.compareAtPriceInCents ?? null,
        currency: variant.currency,
        availableStock: inventory?.availableStock ?? 0,
      };
    }),
  );

  const images = await db
    .select()
    .from(productImages)
    .where(eq(productImages.productId, product.id))
    .orderBy(productImages.sortOrder);

  // Purchase-time customizations (ISS-115): option definitions with values,
  // ordered for deterministic rendering. Deltas shown here are display-only;
  // checkout re-resolves pricing server-side.
  const optionRows = await db
    .select()
    .from(productOptions)
    .where(eq(productOptions.productId, product.id))
    .orderBy(productOptions.sortOrder);

  const valueRows =
    optionRows.length > 0
      ? await db
          .select()
          .from(productOptionValues)
          .where(inArray(productOptionValues.optionId, optionRows.map((option) => option.id)))
          .orderBy(productOptionValues.sortOrder)
      : [];

  const customOptions = optionRows.map((option) => ({
    id: option.id,
    name: option.name,
    type: option.type as "select" | "text" | "checkbox",
    required: option.required,
    values: valueRows
      .filter((value) => value.optionId === option.id)
      .map((value) => ({
        id: value.id,
        value: value.value,
        priceDeltaInCents: value.priceDeltaInCents,
      })),
  }));

  return { product, enrichedVariants, images, customOptions };
}
