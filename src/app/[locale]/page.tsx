import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/modules/seo/metadata";
import { db } from "@/infrastructure/db/client";
import { categories } from "@/infrastructure/db/schema";
import { asc } from "drizzle-orm";
import { loadFeaturedProducts } from "@/modules/catalog/browse";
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

// Request-time by construction (ISS-190 SR-AC-01, measured): the localized
// shell reads cookies (theme/session), and the featured strip renders live
// price and stock. `revalidate` is inert here; #83 owns CDN headers and tag
// invalidation once the shell can be split from the nonce.
export const dynamic = "force-dynamic";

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

  // One relational read (ISS-190 / #176): products + display-ordered variants +
  // inventory in a constant number of statements. The previous 1 + 8x2 loop
  // grew with the catalog; this does not.
  const enrichedProducts = await loadFeaturedProducts(8);

  // Deterministic storefront category order rather than physical table order.
  const categoryRows = await db
    .select()
    .from(categories)
    .orderBy(asc(categories.sortOrder), asc(categories.name))
    .limit(12);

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
    <section className="mx-auto max-w-page bg-surface-page px-4 py-16 sm:px-6 lg:px-8">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-fg-default">{tHome("featuredTitle")}</h2>
          <p className="mt-1 text-sm text-fg-muted">{tHome("featuredSubtitle")}</p>
        </div>
        <Link
          href={`/${locale}/catalog`}
          className="text-sm font-semibold text-fg-link hover:underline"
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
            className="group flex min-w-0 flex-col justify-between rounded-xl border border-border-subtle bg-surface-card p-5 shadow-xs transition hover:border-border-strong hover:shadow-md"
          >
            <div>
              <div className="flex aspect-4/3 w-full items-center justify-center rounded-lg bg-surface-muted text-2xl font-bold text-fg-subtle group-hover:bg-surface-hover transition">
                {product.title.charAt(0)}
              </div>
              <div className="mt-4 flex items-start justify-between gap-2">
                <h3 className="min-w-0 break-words text-base font-bold text-fg-default group-hover:underline">
                  {product.title}
                </h3>
                <span className="shrink-0 text-sm font-semibold text-fg-default">
                  {formatMoney(product.priceInCents, product.currency as CurrencyCode, locale)}
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-fg-muted">{product.description}</p>
            </div>

            <div className="mt-4 pt-3 border-t border-border-subtle flex items-center justify-between">
              {(product.availableStock ?? 0) > 0 ? (
                <span className="inline-flex items-center rounded-full bg-status-success-bg px-2.5 py-0.5 text-xs font-medium text-status-success-fg">
                  {tCatalog("inStock", { count: product.availableStock ?? 0 })}
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-status-error-bg px-2.5 py-0.5 text-xs font-medium text-status-error-fg">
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

