import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { products, productVariants, inventoryLevels, categories } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";
import { CurrencyCode } from "@/modules/pricing/types";
import { ProductCardSlotFallback } from "@/components/catalog/product-card-slot";
import { CommerceScreen } from "@/themes/screen-registry";
import { toCatalogScreenProps } from "@/themes/screen-props";
import { StoreSlot } from "@/themes/slot-registry";
import type { ProductCardSlotProps } from "@/themes/slot-contracts";
import { absoluteUrl } from "@/modules/seo/site-url";
import { buildPageMetadata } from "@/modules/seo/metadata";
import { itemListJsonLd, serializeJsonLd } from "@/modules/seo/json-ld";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";

interface CatalogPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    q?: string | string[];
    category?: string;
    inStock?: string;
    sort?: string;
    /**
     * ISS-113 facets: `?attr_<key>=<value>` filters products whose public
     * `products.attributes[key]` matches (case-insensitive exact match).
     */
    [key: `attr_${string}`]: string | undefined;
  }>;
}

/**
 * SEO metadata for the catalog (ISS-114, SEO-AC-03). The canonical is the
 * unfiltered catalog path (filter query params are intentionally excluded so
 * faceted URLs do not fragment indexability).
 */
export async function generateMetadata({ params }: CatalogPageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Catalog" });
  return buildPageMetadata({
    locale,
    path: "/catalog",
    title: t("title"),
    description: t("subtitle"),
  });
}

/** Decorative glyph for the no-results region (`EmptyState` marks it aria-hidden). */
function SearchGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      className="h-8 w-8"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-3.5-3.5" strokeLinecap="round" />
    </svg>
  );
}

export default async function CatalogPage({ params, searchParams }: CatalogPageProps) {
  const { locale } = await params;
  const searchParamsObj = await searchParams;
  const { q: repeatedQ, category = "", inStock = "", sort = "featured" } = searchParamsObj;
  // Normalize once: the filter below and `hasActiveFilters` must agree, or a
  // whitespace-only `q` excludes every product while the empty region claims
  // the catalog itself is empty (and withholds the clear-filters link).
  // `?q=a&q=b` arrives as an array — take the last value, as a form would, and
  // never call `.trim()` on it (the declared type only describes the common case).
  const q = (Array.isArray(repeatedQ) ? (repeatedQ.at(-1) ?? "") : (repeatedQ ?? "")).trim();
  const t = await getTranslations({ locale, namespace: "Catalog" });

  // ISS-113 facet filters: every `attr_<key>=<value>` param narrows the grid to
  // products whose public attributes match (case-insensitive exact match).
  const attributeFilters: Array<{ key: string; value: string }> = [];
  for (const [key, value] of Object.entries(searchParamsObj)) {
    if (key.startsWith("attr_") && typeof value === "string" && value.trim() !== "") {
      attributeFilters.push({ key: key.slice("attr_".length), value: value.trim() });
    }
  }

  // Is the shopper filtering, or is the store empty? The empty region below
  // depends on the answer, so it is computed once from the parsed query.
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
      const cat = allCategories.find((c) => c.id === product.categoryId);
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
    .filter((p) => {
      if (q && !`${p.title} ${p.description ?? ""}`.toLowerCase().includes(q.toLowerCase())) {
        return false;
      }
      if (category && p.categorySlug !== category) {
        return false;
      }
      if (inStock === "1" && p.availableStock <= 0) {
        return false;
      }
      for (const { key, value } of attributeFilters) {
        const actual = p.attributes[key];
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

  const content = (
    <div className="mx-auto max-w-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-zinc-200 pb-6">
        <h1 className="text-3xl font-bold tracking-tight text-zinc-900">{t("title")}</h1>
        <p className="mt-2 text-sm text-zinc-600">{t("subtitle")}</p>
      </div>

      {/* Filter Bar */}
      <form
        method="GET"
        className="mt-6 grid grid-cols-1 gap-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4 sm:grid-cols-4"
      >
        {/* Preserve active attribute facets across GET submissions (ISS-113). */}
        {attributeFilters.map((facet) => (
          <input key={facet.key} type="hidden" name={`attr_${facet.key}`} value={facet.value} />
        ))}
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder={t("searchPlaceholder")}
          className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
        />
        <select
          name="category"
          defaultValue={category}
          className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">{t("allCategories")}</option>
          {allCategories.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          name="sort"
          defaultValue={sort}
          className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
        >
          <option value="featured">{t("sortFeatured")}</option>
          <option value="price-asc">{t("sortPriceAsc")}</option>
          <option value="price-desc">{t("sortPriceDesc")}</option>
        </select>
        <button
          type="submit"
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800"
        >
          {t("sortBy")}
        </button>
      </form>

      <p className="mt-4 text-xs text-zinc-500">{t("showingCount", { count: filtered.length })}</p>

      {filtered.length === 0 ? (
        // State 2 — "no results". Two different truths, two different regions:
        // filters that matched nothing (fixable by clearing them) are not the
        // same as a catalog with nothing published (fixable only by the store).
        // Telling a shopper to "reset filters" when there are no products at all
        // sends them in a circle.
        <EmptyState
          data-testid={hasActiveFilters ? "catalog-no-results" : "catalog-empty"}
          className="mt-12 bg-surface-card py-12"
          icon={<SearchGlyph />}
          title={hasActiveFilters ? t("emptyFilteredTitle") : t("emptyCatalogTitle")}
          description={hasActiveFilters ? t("emptyFilteredHint") : t("emptyCatalogHint")}
          action={
            hasActiveFilters ? (
              <Button asChild variant="primary">
                <Link href={`/${locale}/catalog`}>{t("clearFilters")}</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((product) => (
            <StoreSlot
              key={product.id}
              name="ProductCard"
              fallback={ProductCardSlotFallback}
              slotProps={{
                id: product.id,
                slug: product.slug,
                title: product.title,
                description: product.description,
                priceInCents: product.priceInCents,
                currency: product.currency,
                compareAtPriceInCents: product.compareAtPriceInCents,
                productType: product.productType as ProductCardSlotProps["productType"],
                availableStock: product.availableStock,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );

  // SEO (ISS-114): ItemList structured data over the visible grid so search
  // engines can enumerate catalog products (absolute, locale-prefixed URLs).
  const catalogItemList = itemListJsonLd(
    filtered.map((product) => ({
      name: product.title,
      url: absoluteUrl(`/${locale}/products/${product.slug}`),
    })),
  );

  return (
    <>
      {/* Raw inline script so the ItemList is in the SSR HTML for crawlers;
          serializeJsonLd `<`-escapes values (safe for dangerouslySetInnerHTML). */}
      <script
        id="catalog-item-list-json-ld"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(catalogItemList) }}
      />
      <CommerceScreen
        name="CatalogScreen"
        props={toCatalogScreenProps({
          locale,
          products: enriched.map((product) => ({
            id: product.id,
            slug: product.slug,
            title: product.title,
            priceInCents: product.priceInCents,
            currency: product.currency,
            productType: product.productType,
          })),
          searchQuery: q,
          selectedCategory: category,
          totalCount: enriched.length,
        })}
        fallback={content}
      />
    </>
  );
}
