import type { ReactNode } from "react";
import type { LegalIdentity } from "@/modules/compliance/types";

export interface HeroSlotProps {
  title?: string;
  subtitle?: string;
  ctaText?: string;
  ctaHref?: string;
  secondaryCtaText?: string;
  secondaryCtaHref?: string;
  image?: { src: string; alt: string };
  price?: { amountInCents: number; currency: string; locale: string; compareAtInCents?: number };
  savingsLabel?: string;
  badge?: string;
}

export interface ProductCardSlotProps {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  priceInCents: number;
  currency: string;
  /** Display-only "was" price (ISS-113). Never feeds checkout or providers. */
  compareAtPriceInCents?: number | null;
  thumbnailUrl?: string | null;
  thumbnailAlt?: string | null;
  hasDisplayVariant?: boolean;
  productType?: "physical" | "digital" | "service" | "booking";
  availableStock?: number;
  badge?: string;
  onAddToCart?: () => void;
}

export interface NavbarSlotProps {
  brandName: string;
  logoUrl?: string;
  cartCount: number;
  currentLocale: string;
  onOpenCart?: () => void;
}

export interface FooterSlotProps {
  /** Server-resolved public identity; never read DB/env from a client slot.
   * The mandatory MX block (or unavailable-identity region on unknown settings)
   * is rendered outside the Footer override;
   * do not hide or replace it with theme-authored business data (ISS-126). */
  legalIdentity?: LegalIdentity;
  brandName: string;
  currentYear: number;
  socialLinks?: Array<{ label: string; href: string }>;
  /** `labelKey` resolves through the `Navigation` footer catalog when present. */
  policyLinks?: Array<{ label: string; labelKey?: string; href: string }>;
}

/** CartDrawer is a client slot; implementations read the shared cart context. */
export type CartDrawerSlotProps = Record<string, never>;

export interface PdpSlotProps {
  product: {
    id: string;
    slug: string;
    title: string;
    description: string;
    priceInCents: number;
    currency: string;
    productType?: "physical" | "digital" | "service" | "booking";
    images?: Array<{ url: string; altText: string }>;
  };
  children?: ReactNode;
}

export type SlotPropsMap = {
  PromoBar: Record<string, never>;
  Header: NavbarSlotProps;
  Footer: FooterSlotProps;
  HeroSection: HeroSlotProps;
  FeaturedGrid: {
    products: Array<Omit<ProductCardSlotProps, "onAddToCart">>;
  };
  FeaturedCategories: { locale: string };
  TrustStrip: Record<string, never>;
  BrandStory: Record<string, never>;
  FaqPreview: Record<string, never>;
  NewsletterSection: Record<string, never>;
  ProductCard: ProductCardSlotProps;
  PdpMediaGallery: PdpSlotProps;
  BookingSlotPicker: { variantId: string; durationMinutes: number };
  CartDrawer: CartDrawerSlotProps;
};
