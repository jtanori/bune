import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/modules/seo/metadata";
import { db } from "@/infrastructure/db/client";
import { products, productVariants, inventoryLevels, categories } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";
import { HeroSection } from "@/components/sections/hero-section";
import { StoreSlot } from "@/themes/slot-registry";
import type { HeroSlotProps, SlotPropsMap } from "@/themes/slot-contracts";
import { CommerceScreen } from "@/themes/screen-registry";
import { TrustStrip } from "@/components/sections/trust-strip";
import { FeaturedCategories } from "@/components/sections/featured-categories";
import { BrandStory } from "@/components/sections/brand-story";
import { FaqPreview } from "@/components/sections/faq-preview";
import { NewsletterSection } from "@/components/sections/newsletter-section";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";

const HeroFallback = (_props: HeroSlotProps) => <HeroSection />;

const FeaturedCategoriesFallback = (_props: { locale: string }) => <FeaturedCategories />;
const TrustStripFallback = (_props: Record<string, never>) => <TrustStrip />;
const BrandStoryFallback = (_props: Record<string, never>) => <BrandStory />;
const FaqPreviewFallback = (_props: Record<string, never>) => <FaqPreview />;
const NewsletterFallback = (_props: Record<string, never>) => <NewsletterSection />;


interface HomePageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Home" });
  return buildPageMetadata({
    locale,
    path: "",
    title: t("heroTitle"),
    description: t("heroSubtitle"),
  });
}

export default async function HomePage({ params }: HomePageProps) {
  const { locale } = await params;
  const tHome = await getTranslations({ locale, namespace: "Home" });
  const tCatalog = await getTranslations({ locale, namespace: "Catalog" });

  const allProducts = await db
    .select()
    .from(products)
    .where(eq(products.isArchived, false))
    .limit(8);

  const enrichedProducts = await Promise.all(
    allProducts.map(async (product) => {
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

      return {
        ...product,
        priceInCents: firstVariant?.priceInCents ?? 0,
        currency: (firstVariant?.currency ?? "USD") as CurrencyCode,
        availableStock: stock,
      };
    })
  );

  const categoryRows = await db.select().from(categories).limit(12);

  const landingProps = {
    locale,
    heroBadge: tHome("heroBadge"),
    featuredProducts: enrichedProducts.map((product) => ({
      id: product.id,
      slug: product.slug,
      title: product.title,
      priceInCents: product.priceInCents,
      currency: product.currency,
    })),
    categories: categoryRows.map((category) => ({
      id: category.id,
      slug: category.slug,
      name: category.name,
    })),
  };

  const featuredGridProducts = enrichedProducts.map((product) => ({
    id: product.id,
    slug: product.slug,
    title: product.title,
    description: product.description,
    priceInCents: product.priceInCents,
    currency: product.currency,
    availableStock: product.availableStock,
  }));

  const FeaturedGridFallback = ({ products }: SlotPropsMap["FeaturedGrid"]) => (
    <section className="mx-auto max-w-page px-4 py-16 sm:px-6 lg:px-8">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-zinc-900">{tHome("featuredTitle")}</h2>
          <p className="mt-1 text-sm text-zinc-600">{tHome("featuredSubtitle")}</p>
        </div>
        <Link
          href={`/${locale}/catalog`}
          className="text-sm font-semibold text-zinc-900 hover:underline"
        >
          {tHome("viewAllProducts")} →
        </Link>
      </div>

      {products.length === 0 ? (
        // State 4 (first launch): a brand-new store used to render a heading, a
        // subtitle, and then nothing. The `featured` region keeps its heading and
        // explains why it is empty, with the one action that makes sense.
        <EmptyState
          data-testid="featured-grid-empty"
          className="mt-8 bg-surface-card py-10"
          title={tHome("featuredEmptyTitle")}
          description={tHome("featuredEmptyHint")}
          action={
            <Button asChild variant="primary">
              <Link href={`/${locale}/catalog`}>{tHome("featuredEmptyCta")}</Link>
            </Button>
          }
        />
      ) : (
      <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {products.map((product) => (
          <Link
            key={product.id}
            href={`/${locale}/products/${product.slug}`}
            className="group flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 shadow-xs transition hover:border-zinc-900 hover:shadow-md"
          >
            <div>
              <div className="flex aspect-4/3 w-full items-center justify-center rounded-lg bg-zinc-100 text-2xl font-bold text-zinc-400 group-hover:bg-zinc-200 transition">
                {product.title.charAt(0)}
              </div>
              <div className="mt-4 flex items-start justify-between gap-2">
                <h3 className="text-base font-bold text-zinc-900 group-hover:underline">
                  {product.title}
                </h3>
                <span className="text-sm font-semibold text-zinc-900">
                  {formatMoney(product.priceInCents, product.currency as CurrencyCode, locale)}
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-zinc-500">{product.description}</p>
            </div>

            <div className="mt-4 pt-3 border-t border-zinc-100 flex items-center justify-between">
              {(product.availableStock ?? 0) > 0 ? (
                <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                  {tCatalog("inStock", { count: product.availableStock ?? 0 })}
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                  {tCatalog("outOfStock")}
                </span>
              )}
            </div>
          </Link>
        ))}
      </div>
      )}
    </section>
  );

  const content = (
    <div>
      <StoreSlot
        name="HeroSection"
        fallback={HeroFallback}
        slotProps={{
          badge: tHome("heroBadge"),
          title: tHome("heroTitle"),
          subtitle: tHome("heroSubtitle"),
          ctaText: tHome("shopCollection"),
          ctaHref: `/${locale}/catalog`,
          secondaryCtaText: tHome("ourStory"),
          secondaryCtaHref: `/${locale}/about`,
        }}
      />

      <StoreSlot
        name="FeaturedGrid"
        fallback={FeaturedGridFallback}
        slotProps={{ products: featuredGridProducts }}
      />

      <StoreSlot name="FeaturedCategories" fallback={FeaturedCategoriesFallback} slotProps={{ locale } } />
      <StoreSlot name="TrustStrip" fallback={TrustStripFallback} slotProps={{} } />
      <StoreSlot name="BrandStory" fallback={BrandStoryFallback} slotProps={{} } />
      <StoreSlot name="FaqPreview" fallback={FaqPreviewFallback} slotProps={{} } />
      <StoreSlot name="NewsletterSection" fallback={NewsletterFallback} slotProps={{} } />
    </div>
  );

  return (
    <CommerceScreen name="LandingScreen" props={landingProps} fallback={content} />
  );
}

