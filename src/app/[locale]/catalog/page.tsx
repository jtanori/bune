import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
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
import { loadCatalogData, type CatalogSearchParams } from "./catalog-data";

interface CatalogPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<CatalogSearchParams>;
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
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const t = await getTranslations({ locale, namespace: "Catalog" });
  const {
    allCategories,
    enriched,
    filtered,
    attributeFilters,
    hasActiveFilters,
    q,
    category,
    sort,
  } = await loadCatalogData(await searchParams);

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
          {allCategories.map((item) => (
            <option key={item.id} value={item.slug}>
              {item.name}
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
        nonce={nonce}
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
        state={filtered.length === 0 ? "empty" : "ready"}
      />
    </>
  );
}
