import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { asc, eq } from "drizzle-orm";
import { brandConfig } from "@/config/brand";
import { db } from "@/infrastructure/db/client";
import { categories } from "@/infrastructure/db/schema";
import { loadHomeProducts } from "@/modules/catalog/featured";
import { getHeroProductId } from "@/modules/settings/service";
import { formatMoney, isOnSale } from "@/modules/pricing/calculator";
import { buildPageMetadata } from "@/modules/seo/metadata";
import { HeroSection } from "@/components/sections/hero-section";
import { ProductCardSlotFallback } from "@/components/catalog/product-card-slot";
import { FeaturedCategories } from "@/components/sections/featured-categories";
import { TrustStrip } from "@/components/sections/trust-strip";
import { BrandStory } from "@/components/sections/brand-story";
import { FaqPreview } from "@/components/sections/faq-preview";
import { NewsletterSection } from "@/components/sections/newsletter-section";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { StoreSlot } from "@/themes/slot-registry";
import type { HeroSlotProps, SlotPropsMap } from "@/themes/slot-contracts";
import { CommerceScreen } from "@/themes/screen-registry";
import { toLandingScreenProps } from "@/themes/screen-props";

interface HomePageProps {
  params: Promise<{ locale: string }>;
}

// Fresh selection, catalog visibility, stock and prices on each request (ISS-190).
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: HomePageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Home" });
  return buildPageMetadata({
    locale,
    path: "",
    title: `${brandConfig.name} | ${t("metaTitle")}`,
    description: t("heroSubtitle"),
  });
}

export default async function HomePage({ params }: HomePageProps) {
  const { locale } = await params;
  const [t, { hero, grid }, categoryRows] = await Promise.all([
    getTranslations({ locale, namespace: "Home" }),
    getHeroProductId().then((selection) => loadHomeProducts(selection)),
    db
      .select({ id: categories.id, slug: categories.slug, name: categories.name })
      .from(categories)
      .where(eq(categories.isActive, true))
      .orderBy(asc(categories.sortOrder), asc(categories.name), asc(categories.id))
      .limit(12),
  ]);
  const previous =
    hero && isOnSale(hero.priceInCents, hero.compareAtPriceInCents)
      ? (hero.compareAtPriceInCents ?? undefined)
      : undefined;
  const catalogHref = `/${locale}/catalog`;
  const heroProps: HeroSlotProps = hero
    ? {
        badge: t("heroBadge"),
        title: hero.title,
        subtitle: hero.description ?? undefined,
        image: hero.thumbnailUrl
          ? { src: hero.thumbnailUrl, alt: hero.thumbnailAlt ?? hero.title }
          : undefined,
        price: {
          amountInCents: hero.priceInCents,
          currency: hero.currency,
          locale,
          compareAtInCents: previous,
        },
        savingsLabel:
          previous == null
            ? undefined
            : t("saveAmount", {
                amount: formatMoney(previous - hero.priceInCents, hero.currency, locale),
              }),
        ctaText: t("viewProduct"),
        ctaHref: `/${locale}/products/${encodeURIComponent(hero.slug)}`,
        secondaryCtaText: t("shopCollection"),
        secondaryCtaHref: catalogHref,
      }
    : {
        title: t("heroTitle"),
        subtitle: t("heroSubtitle"),
        ctaText: t("shopCollection"),
        ctaHref: catalogHref,
      };

  const FeaturedGridFallback = ({ products }: SlotPropsMap["FeaturedGrid"]) => (
    <section
      data-testid="featured-grid"
      aria-labelledby="featured-title"
      className="mx-auto max-w-page px-4 pb-7 pt-5 sm:px-8 lg:px-16 xl:px-20 xl:pb-9 xl:pt-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <div>
          <p className="text-3xs font-bold uppercase tracking-wider text-fg-link">
            {t("featuredTitle")}
          </p>
          <h2 id="featured-title" className="mt-1 text-2xl font-bold tracking-heading xl:text-3xl">
            {products.some((p) => isOnSale(p.priceInCents, p.compareAtPriceInCents))
              ? t("featuredOffers")
              : t("featuredSubtitle")}
          </h2>
        </div>
        <Link
          href={catalogHref}
          className="inline-flex items-center gap-2 py-1 text-xs font-semibold text-fg-link hover:underline"
        >
          {t("viewAllProducts")} <span aria-hidden="true">→</span>
        </Link>
      </div>
      {products.length === 0 ? (
        <EmptyState
          data-testid="featured-grid-empty"
          className="mt-5 bg-surface-sunken py-10"
          title={t("featuredEmptyTitle")}
          description={t("featuredEmptyHint")}
          action={
            <Button asChild>
              <Link href={catalogHref}>{t("featuredEmptyCta")}</Link>
            </Button>
          }
        />
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-3 min-[375px]:grid-cols-2 sm:gap-4 lg:grid-cols-4 xl:gap-5">
          {products.map((product) => (
            <ProductCardSlotFallback key={product.id} {...product} placement="home" />
          ))}
        </div>
      )}
    </section>
  );

  const content = (
    <div>
      <StoreSlot name="HeroSection" fallback={HeroSection} slotProps={heroProps} />
      <StoreSlot name="TrustStrip" fallback={TrustStrip} slotProps={{}} />
      <StoreSlot
        name="FeaturedGrid"
        fallback={FeaturedGridFallback}
        slotProps={{ products: grid }}
      />
      <StoreSlot name="FeaturedCategories" fallback={FeaturedCategories} slotProps={{ locale }} />
      <StoreSlot name="BrandStory" fallback={BrandStory} slotProps={{}} />
      <StoreSlot name="FaqPreview" fallback={FaqPreview} slotProps={{}} />
      <StoreSlot name="NewsletterSection" fallback={NewsletterSection} slotProps={{}} />
    </div>
  );
  return (
    <CommerceScreen
      name="LandingScreen"
      props={toLandingScreenProps({
        locale,
        heroBadge: heroProps.badge,
        featuredProducts: grid,
        categories: categoryRows,
      })}
      fallback={content}
    />
  );
}
