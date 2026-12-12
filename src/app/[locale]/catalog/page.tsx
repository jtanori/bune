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
import { catalogPageHref, catalogResetHref } from "@/modules/catalog/browse-filters";
import { loadCatalogData, type CatalogSearchParams } from "./catalog-data";
import { CatalogFilterBar } from "./catalog-filter-bar";
import { CatalogPagination } from "./catalog-pagination";

interface CatalogPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<CatalogSearchParams>;
}

// Request-time by construction (ISS-190 SR-AC-01, measured): the localized
// shell reads cookies (theme/session), catalog reads searchParams, and the CSP
// nonce comes from headers. `revalidate` is inert here; #83 owns CDN headers and
// tag invalidation once the shell can be split from the nonce.
export const dynamic = "force-dynamic";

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
  const { rows, categories, filters, totalCount, range, hasActiveFilters } = await loadCatalogData(
    await searchParams,
  );

  const resetHref = catalogResetHref(locale);
  // Out-of-range is its own truth: the total is real, this page simply is not.
  const showOutOfRange = range.outOfRange;
  // A page that holds no rows reports no range; it states the total instead.
  const rangeLabel = showOutOfRange
    ? t("showingTotal", { total: totalCount })
    : t("showingRange", { start: range.start, end: range.end, total: totalCount });

  const content = (
    <div className="mx-auto max-w-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-border-subtle pb-6">
        <h1 className="text-3xl font-bold tracking-tight text-fg-default">{t("title")}</h1>
        <p className="mt-2 text-sm text-fg-muted">{t("subtitle")}</p>
      </div>

      <CatalogFilterBar
        filters={filters}
        categories={categories}
        labels={{
          searchPlaceholder: t("searchPlaceholder"),
          allCategories: t("allCategories"),
          allStock: t("allStock"),
          inStockOnly: t("inStockOnly"),
          sortFeatured: t("sortFeatured"),
          sortPriceAsc: t("sortPriceAsc"),
          sortPriceDesc: t("sortPriceDesc"),
          apply: t("sortBy"),
        }}
      />

      {totalCount > 0 && (
        <p className="mt-4 text-xs text-fg-muted" data-testid="catalog-range">
          {rangeLabel}
        </p>
      )}

      {totalCount === 0 ? (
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
                <Link href={resetHref}>{t("clearFilters")}</Link>
              </Button>
            ) : undefined
          }
        />
      ) : showOutOfRange ? (
        // State 3 — the requested page is past the end. Honest total, one
        // action that returns to data, and no fake "empty catalog" framing.
        <EmptyState
          data-testid="catalog-page-out-of-range"
          className="mt-12 bg-surface-card py-12"
          icon={<SearchGlyph />}
          title={t("pageOutOfRangeTitle")}
          description={t("pageOutOfRangeHint", { total: totalCount, page: filters.page })}
          action={
            <Button asChild variant="primary">
              {/* Same filters, page 1 — `catalogPageHref` omits `page=1`. */}
              <Link href={catalogPageHref(locale, filters, 1)}>{t("backToFirstPage")}</Link>
            </Button>
          }
        />
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((product) => (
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
                hasDisplayVariant: product.hasDisplayVariant,
                thumbnailUrl: product.thumbnailUrl,
                thumbnailAlt: product.thumbnailAlt,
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
    rows.map((product) => ({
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
          products: rows.map((product) => ({
            id: product.id,
            slug: product.slug,
            title: product.title,
            priceInCents: product.priceInCents,
            currency: product.currency,
            productType: product.productType,
          })),
          searchQuery: filters.q,
          selectedCategory: filters.category,
          totalCount,
        })}
        fallback={content}
        state={totalCount === 0 ? "empty" : "ready"}
      />
      {/* Paging lives outside the replaceable screen on purpose. A full-screen
          theme pack draws its own CatalogScreen from `props.products` and is
          free to ignore `children`, so a footer nested in the fallback would
          vanish under that pack and strand every shopper on page 1. These
          controls are route policy (which 24 rows exist), not themeable markup. */}
      {/* Paging is a sibling of the replaceable screen, never part of it: a
          theme pack may render its own CatalogScreen from `props.products` and
          discard `children`, which would strand every shopper on page 1 (and,
          past the end, leave no way back — the recovery EmptyState is body
          content too). Rendered for all three states; `range.outOfRange` gives
          it the reduced "previous page" form. */}
      {totalCount > 0 && (
        <CatalogPagination
          locale={locale}
          filters={filters}
          range={range}
          totalCount={totalCount}
        />
      )}
    </>
  );
}
