import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { products, productVariants } from "@/infrastructure/db/schema";

/**
 * Route-owned PDP reads (ISS-190 / #176).
 *
 * One relational read replaces `1 + N` inventory lookups: the product, every
 * variant with its inventory level, its images, and its customization options
 * with values all come back in a constant number of statements, however many
 * variants the product has.
 *
 * Every variant is returned, inactive ones included: the PDP must still render
 * them, and inactive-variant correctness (price ranges, badges, disabling a
 * purchase) belongs to ISS-192, not here.
 */
export async function loadProductPageData(slug: string) {
  // Archived products are invisible here (`notFound()`), so the visibility
  // predicate belongs in the statement: a request for a previously public slug
  // is rejected before PostgreSQL loads variants, inventory, images, and
  // customization options for a product no visitor may see.
  const product = await db.query.products.findFirst({
    where: and(eq(products.slug, slug), eq(products.isArchived, false)),
    with: {
      variants: {
        orderBy: [
          desc(productVariants.isActive),
          asc(productVariants.createdAt),
          asc(productVariants.id),
        ],
        with: { inventoryLevel: true },
      },
      images: { orderBy: (images, { asc }) => [asc(images.sortOrder), asc(images.id)] },
      options: {
        orderBy: (options, { asc }) => [asc(options.sortOrder)],
        with: { values: { orderBy: (values, { asc }) => [asc(values.sortOrder)] } },
      },
    },
  });
  if (!product) return null;

  const enrichedVariants = product.variants.map((variant) => ({
    id: variant.id,
    name: variant.name,
    sku: variant.sku,
    priceInCents: variant.priceInCents,
    // ISS-113: display-only sale price; checkout always charges priceInCents.
    compareAtPriceInCents: variant.compareAtPriceInCents ?? null,
    currency: variant.currency,
    availableStock: variant.inventoryLevel?.availableStock ?? 0,
  }));

  // Purchase-time customizations (ISS-115): option definitions with values,
  // ordered for deterministic rendering. Deltas shown here are display-only;
  // checkout re-resolves pricing server-side.
  const customOptions = product.options.map((option) => ({
    id: option.id,
    name: option.name,
    type: option.type as "select" | "text" | "checkbox",
    required: option.required,
    values: option.values.map((value) => ({
      id: value.id,
      value: value.value,
      priceDeltaInCents: value.priceDeltaInCents,
    })),
  }));

  return { product, enrichedVariants, images: product.images, customOptions };
}
