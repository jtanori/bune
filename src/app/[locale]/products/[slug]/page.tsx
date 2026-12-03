import { notFound } from "next/navigation";
import { CommerceScreen } from "@/themes/screen-registry";
import { toProductDetailScreenProps } from "@/themes/screen-props";
import { db } from "@/infrastructure/db/client";
import { products, productVariants, inventoryLevels } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";
import { ProductDetailClient } from "@/components/pdp/product-detail-client";

interface ProductPageProps {
  params: Promise<{
    locale: string;
    slug: string;
  }>;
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
        currency: v.currency,
        availableStock: inv?.availableStock ?? 0,
      };
    })
  );

  const content = (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <ProductDetailClient
        locale={locale}
        product={{
          id: product.id,
          title: product.title,
          slug: product.slug,
          description: product.description ?? "",
        }}
        variants={enrichedVariants}
      />
    </div>
  );

  const firstVariant = enrichedVariants[0];
  return (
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
      })}
      fallback={content}
    />
  );
}

