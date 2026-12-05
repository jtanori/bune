import type { ReactNode } from "react";

export interface LandingScreenProps {
  locale: string;
  heroBadge?: string;
  featuredProducts?: Array<{
    id: string;
    slug: string;
    title: string;
    priceInCents: number;
    currency: string;
    thumbnailUrl?: string | null;
  }>;
  categories?: Array<{
    id: string;
    slug: string;
    name: string;
    count?: number;
  }>;
}

export interface CatalogScreenProps {
  locale: string;
  products: Array<{
    id: string;
    slug: string;
    title: string;
    priceInCents: number;
    currency: string;
    thumbnailUrl?: string | null;
    productType?: string;
  }>;
  searchQuery?: string;
  selectedCategory?: string;
  totalCount: number;
}

export interface ProductDetailScreenProps {
  locale: string;
  product: {
    id: string;
    slug: string;
    title: string;
    description: string;
    priceInCents: number;
    currency: string;
    productType?: "physical" | "digital" | "service" | "booking";
    variants?: Array<{
      id: string;
      sku: string;
      title: string;
      priceInCents: number;
      stockQuantity: number;
    }>;
    images?: Array<{ url: string; altText: string }>;
  };
}

/** Presentation only. Overrides must render unchecked, required terms/privacy
 * controls with policy links outside their labels (LegalConsent or equivalent)
 * and submit through checkoutAction or
 * POST /api/v1/checkout. Never supply policy versions/timestamps or bypass the
 * shared server consent gate by calling order persistence (ISS-126). */
export interface CheckoutScreenProps {
  locale: string;
  items: Array<{
    variantId: string;
    title: string;
    quantity: number;
    priceInCents: number;
  }>;
  subtotalInCents: number;
  currency: string;
  stripePublicKey?: string;
  conektaPublicKey?: string;
}

export interface OrderConfirmationScreenProps {
  locale: string;
  orderNumber: string;
  totalInCents: number;
  currency: string;
  status: string;
  items: Array<{
    title: string;
    quantity: number;
    unitPriceInCents: number;
  }>;
}

export interface InstitutionalPageScreenProps {
  locale: string;
  title: string;
  description?: string;
  contentHtml?: string;
  children?: ReactNode;
}

export type CommerceScreenName =
  | "LandingScreen"
  | "CatalogScreen"
  | "ProductDetailScreen"
  | "CheckoutScreen"
  | "OrderConfirmationScreen"
  | "AboutScreen"
  | "ContactScreen"
  | "FaqScreen"
  | "TermsScreen"
  | "PrivacyScreen";

export interface CommerceScreenPropsMap {
  LandingScreen: LandingScreenProps;
  CatalogScreen: CatalogScreenProps;
  ProductDetailScreen: ProductDetailScreenProps;
  CheckoutScreen: CheckoutScreenProps;
  OrderConfirmationScreen: OrderConfirmationScreenProps;
  AboutScreen: InstitutionalPageScreenProps;
  ContactScreen: InstitutionalPageScreenProps;
  FaqScreen: InstitutionalPageScreenProps;
  TermsScreen: InstitutionalPageScreenProps;
  PrivacyScreen: InstitutionalPageScreenProps;
}
