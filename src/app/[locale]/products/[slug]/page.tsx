import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CommerceScreen } from "@/themes/screen-registry";
import { toProductDetailScreenProps } from "@/themes/screen-props";
import { db } from "@/infrastructure/db/client";
import {
  products,
  productVariants,
  inventoryLevels,
  productImages,
  productOptions,
  productOptionValues,
} from "@/infrastructure/db/schema";
import { eq, inArray } from "drizzle-orm";
import { ProductDetailClient } from "@/components/pdp/product-detail-client";
import { BookingSlotPicker } from "@/components/pdp/booking-slot-picker";
import { PdpMediaGalleryFallback } from "@/components/pdp/pdp-media-gallery";
import { StoreSlot } from "@/themes/slot-registry";
import type { PdpSlotProps } from "@/themes/slot-contracts";
import { absoluteUrl } from "@/modules/seo/site-url";
import { buildPageMetadata } from "@/modules/seo/metadata";
import { productPageJsonLd, serializeJsonLd } from "@/modules/seo/json-ld";
import { productImageUrl } from "@/modules/catalog/image-upload";

interface ProductPageProps {
  params: Promise<{
    locale: string;
    slug: string;
  }>;
}

/**
 * SEO metadata for the product detail page (ISS-114, SEO-AC-03): locale-aware
 * title/description, canonical URL, hreflang alternates, OG + Twitter cards.
 * Archived/unknown slugs get empty metadata (the page itself 404s).
 */
export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const { locale, slug } = await params;

  const [product] = await db
    .select({
      id: products.id,
      title: products.title,
      description: products.description,
      isArchived: products.isArchived,
    })
    .from(products)
    .where(eq(products.slug, slug))
    .limit(1);

  if (!product || product.isArchived) return {};

  const imageRows = await db
    .select({ id: productImages.id, url: productImages.url })
    .from(productImages)
    .where(eq(productImages.productId, product.id))
    .orderBy(productImages.sortOrder);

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

  const [product] = await db
    .select()
    .from(products)
    .where(eq(products.slug, slug))
    .limit(1);

  if (!product || product.isArchived) {
    notFound();
  }

  const rawVariants = await db
    .select()
    .from(productVariants)
    .where(eq(productVariants.productId, product.id));

  const enrichedVariants = await Promise.all(
    rawVariants.map(async (v) => {
      const [inv] = await db
        .select()
        .from(inventoryLevels)
        .where(eq(inventoryLevels.variantId, v.id))
        .limit(1);

      return {
        id: v.id,
        name: v.name,
        sku: v.sku,
        priceInCents: v.priceInCents,
        // ISS-113: display-only sale price; checkout always charges priceInCents.
        compareAtPriceInCents: v.compareAtPriceInCents ?? null,
        currency: v.currency,
        availableStock: inv?.availableStock ?? 0,
      };
    })
  );

  const images = await db
    .select()
    .from(productImages)
    .where(eq(productImages.productId, product.id))
    .orderBy(productImages.sortOrder);

  // Purchase-time customizations (ISS-115): option definitions with values,
  // ordered for deterministic rendering. Deltas shown here are display-only;
  // checkout re-resolves pricing server-side.
  const optionRows = await db
    .select()
    .from(productOptions)
    .where(eq(productOptions.productId, product.id))
    .orderBy(productOptions.sortOrder);

  const valueRows =
    optionRows.length > 0
      ? await db
          .select()
          .from(productOptionValues)
          .where(inArray(productOptionValues.optionId, optionRows.map((o) => o.id)))
          .orderBy(productOptionValues.sortOrder)
      : [];

  const customOptions = optionRows.map((option) => ({
    id: option.id,
    name: option.name,
    type: option.type as "select" | "text" | "checkbox",
    required: option.required,
    values: valueRows
      .filter((value) => value.optionId === option.id)
      .map((value) => ({
        id: value.id,
        value: value.value,
        priceDeltaInCents: value.priceDeltaInCents,
      })),
  }));

  const firstVariant = enrichedVariants[0];
  const slotProduct: PdpSlotProps["product"] = {
    id: product.id,
    slug: product.slug,
    title: product.title,
    description: product.description ?? "",
    priceInCents: firstVariant?.priceInCents ?? 0,
    currency: firstVariant?.currency ?? "USD",
    productType: product.productType as PdpSlotProps["product"]["productType"],
    images: images.map((image) => ({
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
  const BookingSlotFallback = ({
    variantId,
  }: {
    variantId: string;
    durationMinutes: number;
  }) => {
    const variant = enrichedVariants.find((v) => v.id === variantId) ?? firstVariant;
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
      images: images.map((image) =>
      absoluteUrl(productImageUrl(product.id, image.id, image.url)),
    ),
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

