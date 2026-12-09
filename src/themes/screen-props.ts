import type { ReactNode } from "react";
import type {
  CatalogScreenProps,
  CheckoutScreenProps,
  InstitutionalPageScreenProps,
  LandingScreenProps,
  OrderConfirmationScreenProps,
  ProductDetailScreenProps,
} from "./screen-contracts";

export interface ProductCardSource {
  id: string;
  slug: string;
  title: string;
  priceInCents: number;
  currency: string;
  thumbnailUrl?: string | null;
  productType?: string;
}

export function toLandingScreenProps(input: {
  locale: string;
  heroBadge?: string;
  featuredProducts?: ProductCardSource[];
  categories?: LandingScreenProps["categories"];
}): LandingScreenProps {
  return {
    locale: input.locale,
    heroBadge: input.heroBadge,
    featuredProducts: (input.featuredProducts ?? []).map((product) => ({
      id: product.id,
      slug: product.slug,
      title: product.title,
      priceInCents: product.priceInCents,
      currency: product.currency,
    })),
    categories: input.categories ?? [],
  };
}

export function toCatalogScreenProps(input: {
  locale: string;
  products: ProductCardSource[];
  searchQuery?: string;
  selectedCategory?: string;
  totalCount?: number;
}): CatalogScreenProps {
  const products = input.products.map((product) => ({
    id: product.id,
    slug: product.slug,
    title: product.title,
    priceInCents: product.priceInCents,
    currency: product.currency,
    thumbnailUrl: product.thumbnailUrl ?? null,
    productType: product.productType,
  }));

  return {
    locale: input.locale,
    products,
    searchQuery: input.searchQuery,
    selectedCategory: input.selectedCategory,
    totalCount: input.totalCount ?? products.length,
  };
}

export function toProductDetailScreenProps(input: {
  locale: string;
  product: {
    id: string;
    slug: string;
    title: string;
    description: string;
    priceInCents: number;
    currency: string;
    productType?: string;
  };
  variants?: Array<{
    id: string;
    sku: string;
    title: string;
    priceInCents: number;
    stockQuantity: number;
  }>;
  images?: Array<{ url: string; altText: string }>;
}): ProductDetailScreenProps {
  return {
    locale: input.locale,
    product: {
      id: input.product.id,
      slug: input.product.slug,
      title: input.product.title,
      description: input.product.description,
      priceInCents: input.product.priceInCents,
      currency: input.product.currency,
      productType: input.product.productType as ProductDetailScreenProps["product"]["productType"],
      variants: input.variants,
      images: input.images,
    },
  };
}

/** Checkout presentation projection: intentionally no client-controlled legal
 * versions/acceptance snapshot. The shared service resolves them for new orders;
 * settled/pending replays preserve original consent, never client replacements. */
export function toCheckoutScreenProps(input: {
  locale: string;
  items: Array<{ variantId: string; title: string; quantity: number; priceInCents: number }>;
  subtotalInCents: number;
  currency: string;
  stripePublicKey?: string;
  conektaPublicKey?: string;
}): CheckoutScreenProps {
  return {
    locale: input.locale,
    items: input.items.map((item) => ({
      variantId: item.variantId,
      title: item.title,
      quantity: item.quantity,
      priceInCents: item.priceInCents,
    })),
    subtotalInCents: input.subtotalInCents,
    currency: input.currency,
    stripePublicKey: input.stripePublicKey,
    conektaPublicKey: input.conektaPublicKey,
  };
}

export function toOrderConfirmationScreenProps(input: {
  locale: string;
  orderNumber: string;
  totalInCents: number;
  currency: string;
  status: string;
  items: Array<{ title: string; quantity: number; unitPriceInCents: number }>;
  deliverables?: Array<{
    id: string;
    title: string;
    contentType: string;
    isFallback: boolean;
  }>;
}): OrderConfirmationScreenProps {
  return {
    locale: input.locale,
    orderNumber: input.orderNumber,
    totalInCents: input.totalInCents,
    currency: input.currency,
    status: input.status,
    items: input.items.map((item) => ({
      title: item.title,
      quantity: item.quantity,
      unitPriceInCents: item.unitPriceInCents,
    })),
    deliverables: input.deliverables?.map((item) => ({
      id: item.id,
      title: item.title,
      contentType: item.contentType,
      isFallback: item.isFallback,
    })),
  };
}

export function toInstitutionalScreenProps(input: {
  locale: string;
  title: string;
  description?: string;
  contentHtml?: string;
  children?: ReactNode;
}): InstitutionalPageScreenProps {
  return {
    locale: input.locale,
    title: input.title,
    description: input.description,
    contentHtml: input.contentHtml,
    children: input.children,
  };
}
