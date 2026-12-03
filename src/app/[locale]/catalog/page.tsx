import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { products, productVariants, inventoryLevels, categories } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";
import { CommerceScreen } from "@/themes/screen-registry";
import { toCatalogScreenProps } from "@/themes/screen-props";

interface CatalogPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    q?: string;
    category?: string;
    inStock?: string;
    sort?: string;
  }>;
}

export default async function CatalogPage({ params, searchParams }: CatalogPageProps) {
  const { locale } = await params;
  const { q = "", category = "", inStock = "", sort = "featured" } = await searchParams;
  const t = await getTranslations({ locale, namespace: "Catalog" });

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
        availableStock: stock,
      };
    })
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
      return true;
    })
    .sort((a, b) => {
      if (sort === "price-asc") return a.priceInCents - b.priceInCents;
      if (sort === "price-desc") return b.priceInCents - a.priceInCents;
      return 0;
    });

  const content = (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-zinc-200 pb-6">
        <h1 className="text-3xl font-bold tracking-tight text-zinc-900">{t("title")}</h1>
        <p className="mt-2 text-sm text-zinc-600">{t("subtitle")}</p>
      </div>

      {/* Filter Bar */}
      <form method="GET" className="mt-6 grid grid-cols-1 gap-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4 sm:grid-cols-4">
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
        <div className="mt-12 rounded-xl border border-zinc-200 bg-white p-12 text-center">
          <p className="text-base font-medium text-zinc-900">{t("noResults")}</p>
          <Link
            href={`/${locale}/catalog`}
            className="mt-4 inline-block rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white"
          >
            {t("resetFilters")}
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((product) => (
            <Link
              key={product.id}
              href={`/${locale}/products/${product.slug}`}
              className="group flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-6 shadow-xs transition hover:border-zinc-900"
            >
              <div>
                <div className="flex aspect-4/3 w-full items-center justify-center rounded-lg bg-zinc-100 text-3xl font-bold text-zinc-400">
                  {product.title.charAt(0)}
                </div>
                <div className="mt-4 flex items-start justify-between">
                  <h2 className="text-base font-bold text-zinc-900 group-hover:underline">{product.title}</h2>
                  <span className="text-sm font-bold text-zinc-900">
                    {formatMoney(product.priceInCents, product.currency, locale)}
                  </span>
                </div>
                <p className="mt-2 text-xs text-zinc-600 line-clamp-2">{product.description}</p>
              </div>
              <div className="mt-4 pt-3 border-t border-zinc-100">
                {product.availableStock > 0 ? (
                  <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                    {t("inStock", { count: product.availableStock })}
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                    {t("outOfStock")}
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );

  return (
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
  );
}

