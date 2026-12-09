import { eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { products, productVariants, inventoryLevels, categories } from "@/infrastructure/db/schema";
import type { CurrencyCode } from "@/modules/pricing/types";

export interface CatalogSearchParams {
  q?: string | string[];
  category?: string;
  inStock?: string;
  sort?: string;
  /** ISS-113 facets: `?attr_<key>=<value>` public attribute filters. */
  [key: `attr_${string}`]: string | undefined;
}

/**
 * Route-owned catalog query and filtering. Kept beside the route so the page
 * composition stays below the surface budget without moving data access into a
 * presentation component.
 */
export async function loadCatalogData(searchParamsObj: CatalogSearchParams) {
  const { q: repeatedQ, category = "", inStock = "", sort = "featured" } = searchParamsObj;
  // Normalize once: the filter and the empty-region copy must agree. Repeated
  // query values use the last value, matching native form submission.
  const q = (Array.isArray(repeatedQ) ? (repeatedQ.at(-1) ?? "") : (repeatedQ ?? "")).trim();

  const attributeFilters: Array<{ key: string; value: string }> = [];
  for (const [key, value] of Object.entries(searchParamsObj)) {
    if (key.startsWith("attr_") && typeof value === "string" && value.trim() !== "") {
      attributeFilters.push({ key: key.slice("attr_".length), value: value.trim() });
    }
  }

  const hasActiveFilters =
    q !== "" || category !== "" || inStock === "1" || attributeFilters.length > 0;

  const allCategories = await db.select().from(categories);
  const rawProducts = await db.select().from(products).where(eq(products.isArchived, false));

  const enriched = await Promise.all(
    rawProducts.map(async (product) => {
      const variants = await db
        .select()
        .from(productVariants)
        .where(eq(productVariants.productId, product.id));
      const firstVariant = variants[0];
      let stock = 0;
      if (firstVariant) {
        const [inv] = await db
          .select()
          .from(inventoryLevels)
          .where(eq(inventoryLevels.variantId, firstVariant.id))
          .limit(1);
        stock = inv?.availableStock ?? 0;
      }
      const cat = allCategories.find((candidate) => candidate.id === product.categoryId);
      return {
        ...product,
        categorySlug: cat?.slug ?? "",
        priceInCents: firstVariant?.priceInCents ?? 0,
        currency: (firstVariant?.currency ?? "USD") as CurrencyCode,
        compareAtPriceInCents: firstVariant?.compareAtPriceInCents ?? null,
        availableStock: stock,
      };
    }),
  );

  const filtered = enriched
    .filter((product) => {
      if (q && !`${product.title} ${product.description ?? ""}`.toLowerCase().includes(q.toLowerCase())) {
        return false;
      }
      if (category && product.categorySlug !== category) {
        return false;
      }
      if (inStock === "1" && product.availableStock <= 0) {
        return false;
      }
      for (const { key, value } of attributeFilters) {
        const actual = product.attributes[key];
        if (!actual || actual.toLowerCase() !== value.toLowerCase()) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      if (sort === "price-asc") return a.priceInCents - b.priceInCents;
      if (sort === "price-desc") return b.priceInCents - a.priceInCents;
      return 0;
    });

  return {
    allCategories,
    enriched,
    filtered,
    attributeFilters,
    hasActiveFilters,
    q,
    category,
    inStock,
    sort,
  };
}
