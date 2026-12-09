import type { ReactNode } from "react";
import type { SurfaceState, SurfaceStateProps } from "@/components/surfaces/surface-state";

/** Shared presentation state and route-authored content for every screen. */
export interface CommerceScreenBaseProps {
  locale: string;
  /** Route-owned markup/actions. Overrides may render it to preserve behavior. */
  children?: ReactNode;
  state?: SurfaceState;
  stateContent?: SurfaceStateProps["stateContent"];
}

export interface LandingScreenProps extends CommerceScreenBaseProps {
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

export interface CatalogScreenProps extends CommerceScreenBaseProps {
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

export interface ProductDetailScreenProps extends CommerceScreenBaseProps {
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
export interface CheckoutScreenProps extends CommerceScreenBaseProps {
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

export interface OrderConfirmationScreenProps extends CommerceScreenBaseProps {
  orderNumber: string;
  totalInCents: number;
  currency: string;
  status: string;
  items: Array<{
    title: string;
    quantity: number;
    unitPriceInCents: number;
  }>;
  /** Public deliverable metadata; download actions remain route-owned. */
  deliverables?: Array<{
    id: string;
    title: string;
    contentType: string;
    isFallback: boolean;
  }>;
}

export interface InstitutionalPageScreenProps extends CommerceScreenBaseProps {
  title: string;
  description?: string;
  contentHtml?: string;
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
