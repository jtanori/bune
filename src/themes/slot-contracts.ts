import type { ReactNode } from "react";

export interface HeroSlotProps {
  title?: string;
  subtitle?: string;
  ctaText?: string;
  ctaHref?: string;
  secondaryCtaText?: string;
  secondaryCtaHref?: string;
  badge?: string;
}

export interface ProductCardSlotProps {
  id: string;
  slug: string;
  title: string;
  priceInCents: number;
  currency: string;
  thumbnailUrl?: string | null;
  productType?: "physical" | "digital" | "service" | "booking";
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
  brandName: string;
  currentYear: number;
  socialLinks?: Array<{ label: string; href: string }>;
  policyLinks?: Array<{ label: string; href: string }>;
}

export interface CartDrawerSlotProps {
  isOpen: boolean;
  onClose: () => void;
  subtotalInCents: number;
  currency: string;
  itemCount: number;
  children?: ReactNode;
}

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
  hero: HeroSlotProps;
  "product-card": ProductCardSlotProps;
  navbar: NavbarSlotProps;
  footer: FooterSlotProps;
  "cart-drawer": CartDrawerSlotProps;
  pdp: PdpSlotProps;
  [customSlot: string]: unknown;
};
