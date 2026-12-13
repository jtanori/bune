import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { CommerceScreen } from "@/themes/screen-registry";
import { toProductDetailScreenProps } from "@/themes/screen-props";
import { db } from "@/infrastructure/db/client";
import { productImages, products } from "@/infrastructure/db/schema";
import { and, eq } from "drizzle-orm";
import { ProductDetailClient } from "@/components/pdp/product-detail-client";
import { BookingSlotPicker } from "@/components/pdp/booking-slot-picker";
import { PdpMediaGalleryFallback } from "@/components/pdp/pdp-media-gallery";
import { StoreSlot } from "@/themes/slot-registry";
import type { PdpSlotProps } from "@/themes/slot-contracts";
import { absoluteUrl } from "@/modules/seo/site-url";
import { buildPageMetadata } from "@/modules/seo/metadata";
import { productPageJsonLd, serializeJsonLd } from "@/modules/seo/json-ld";
import { productImageUrl } from "@/modules/catalog/image-upload";
import { loadProductPageData } from "./product-data";

interface ProductPageProps {
  params: Promise<{
    locale: string;
    slug: string;
  }>;
}

// Request-time by construction (ISS-190 SR-AC-01, measured): the localized
// shell reads cookies (theme/session) and this route reads the CSP nonce from
// headers. `revalidate` is inert here; #83 owns CDN headers and tag
// invalidation once the shell can be split from the nonce.
export const dynamic = "force-dynamic";

/**
 * SEO metadata for the product detail page (ISS-114, SEO-AC-03): locale-aware
 * title/description, canonical URL, hreflang alternates, OG + Twitter cards.
 * Archived/unknown slugs get empty metadata (the page itself 404s).
 */
export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { locale, slug } = await params;

  const [product] = await db
    .select({
      id: products.id,
      title: products.title,
      description: products.description,
    })
    .from(products)
    .where(and(eq(products.slug, slug), eq(products.isArchived, false)))
    .limit(1);

  // Archived products are not public: stop before the image lookup below.
  if (!product) return {};

  const imageRows = await db
    .select({ id: productImages.id, url: productImages.url })
    .from(productImages)
    .where(eq(productImages.productId, product.id))
    .orderBy(productImages.sortOrder, productImages.id);

  return buildPageMetadata({
    locale,
    path: `/products/${slug}`,
    title: product.title,
    description: product.description,
    images: imageRows.map((image) => productImageUrl(product.id, image.id, image.url)),
  });
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { locale, slug } = await params;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const data = await loadProductPageData(slug);
  if (!data) notFound();

  const { product, enrichedVariants, images, customOptions } = data;
  const firstVariant = enrichedVariants[0];
  const slotProduct: PdpSlotProps["product"] = {
    id: product.id,
    slug: product.slug,
    title: product.title,
    description: product.description ?? "",
    priceInCents: firstVariant?.priceInCents ?? 0,
    currency: firstVariant?.currency ?? "USD",
    productType: product.productType as PdpSlotProps["product"]["productType"],
    // UI slots only receive owned uploads. The existing SEO contract also
    // supports legacy URL records, but those must not become optimized images.
    images: images
      .filter((image) => image.url.startsWith(`products/${product.id}/`))
      .map((image) => ({
        url: productImageUrl(product.id, image.id, image.url),
        altText: image.altText ?? product.title,
      })),
  };

  const mediaGallery = (
    <StoreSlot
      name="PdpMediaGallery"
      fallback={PdpMediaGalleryFallback}
      slotProps={{ product: slotProduct }}
    />
  );

  // The booking picker needs variant copy that the slot contract does not
  // carry, so the fallback closes over the resolved variant.
  const BookingSlotFallback = ({ variantId }: { variantId: string; durationMinutes: number }) => {
    const variant =
      enrichedVariants.find((candidate) => candidate.id === variantId) ?? firstVariant;
    if (!variant) return null;
    return (
      <BookingSlotPicker
        variantId={variantId}
        variantName={variant.name}
        productTitle={product.title}
        priceInCents={variant.priceInCents}
        sku={variant.sku}
      />
    );
  };

  const bookingPicker =
    product.productType === "booking" && firstVariant ? (
      // product_variants has no duration column; bookings default to 30 minutes.
      <StoreSlot
        name="BookingSlotPicker"
        fallback={BookingSlotFallback}
        slotProps={{ variantId: firstVariant.id, durationMinutes: 30 }}
      />
    ) : null;

  // SEO (ISS-114, SEO-AC-02): Product + Offer + BreadcrumbList structured data.
  // Offer prices come ONLY from variant priceInCents — the display-only sale
  // price (compareAtPriceInCents) is never emitted as an offer price.
  const tNav = await getTranslations({ locale, namespace: "Navigation" });
  const productUrl = absoluteUrl(`/${locale}/products/${product.slug}`);
  const productJsonLd = productPageJsonLd({
    product: {
      title: product.title,
      description: product.description,
      images: images.map((image) => absoluteUrl(productImageUrl(product.id, image.id, image.url))),
      offers: enrichedVariants.map((variant) => ({
        priceInCents: variant.priceInCents,
        currency: variant.currency,
        availableStock: variant.availableStock,
      })),
      url: productUrl,
      sku: firstVariant?.sku,
    },
    breadcrumb: [
      { name: tNav("home"), url: absoluteUrl(`/${locale}`) },
      { name: tNav("catalog"), url: absoluteUrl(`/${locale}/catalog`) },
      { name: product.title, url: productUrl },
    ],
  });

  const content = (
    <div className="mx-auto max-w-page px-4 py-12 sm:px-6 lg:px-8">
      <ProductDetailClient
        locale={locale}
        product={{
          id: product.id,
          title: product.title,
          slug: product.slug,
          description: product.description ?? "",
          // ISS-113: public, filterable product specs rendered as a spec list.
          attributes: product.attributes,
        }}
        variants={enrichedVariants}
        customOptions={customOptions}
        mediaGallery={mediaGallery}
        bookingPicker={bookingPicker}
      />
    </div>
  );

  return (
    <>
      {/* Raw inline script (not next/script) so the JSON-LD is guaranteed to be
          in the SSR HTML for crawlers and rich-snippet validators. Values are
          `<`-escaped by serializeJsonLd — safe for dangerouslySetInnerHTML. */}
      <script
        id="pdp-product-json-ld"
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(productJsonLd) }}
      />
      <CommerceScreen
        name="ProductDetailScreen"
        props={toProductDetailScreenProps({
          locale,
          product: {
            id: product.id,
            slug: product.slug,
            title: product.title,
            description: product.description ?? "",
            priceInCents: firstVariant?.priceInCents ?? 0,
            currency: firstVariant?.currency ?? "USD",
            productType: product.productType ?? undefined,
          },
          variants: enrichedVariants.map((variant) => ({
            id: variant.id,
            sku: variant.sku,
            title: variant.name,
            priceInCents: variant.priceInCents,
            stockQuantity: variant.availableStock,
          })),
          images: slotProduct.images,
        })}
        fallback={content}
      />
    </>
  );
}
