export type ThemeId = "minimal-mono" | "warm-editorial" | "cyber-modern" | (string & {});

export interface ThemeColorTokens {
  surfacePage: string;
  surfaceCard: string;
  surfaceElevated: string;
  surfaceMuted: string;
  fgDefault: string;
  fgMuted: string;
  fgSubtle: string;
  fgInverse: string;
  brandPrimary: string;
  brandPrimaryHover: string;
  brandPrimaryFg: string;
  brandAccent: string;
  borderSubtle: string;
  borderDefault: string;
  borderStrong: string;
  statusSuccess: string;
  statusWarning: string;
  statusError: string;
  statusInfo: string;
}

export interface ThemeTypographyTokens {
  fontSans: string;
  fontDisplay: string;
  fontMono: string;
  headingTracking: string;
  headingWeight: string;
}

export interface ThemeShapeTokens {
  radiusSm: string;
  radiusMd: string;
  radiusLg: string;
  radiusXl: string;
  radiusFull: string;
}

export interface ThemeLayoutConfig {
  headerStyle: "minimal" | "centered" | "bordered";
  heroVariant: "split" | "centered" | "editorial";
  cardStyle: "minimal" | "bordered" | "elevated";
  showPromoBar: boolean;
  showTrustStrip: boolean;
  showBrandStory: boolean;
  showFaqPreview: boolean;
  showNewsletter: boolean;
}

export interface ThemePreset {
  id: ThemeId;
  name: string;
  description: string;
  light: ThemeColorTokens;
  dark: ThemeColorTokens;
  /** Optional flat token bag used by imported theme packs. */
  tokens?: Record<string, unknown>;
  typography: ThemeTypographyTokens;
  shape: ThemeShapeTokens;
  layout: ThemeLayoutConfig;
}

export type StorefrontSlotName =
  | "PromoBar"
  | "Header"
  | "Footer"
  | "HeroSection"
  | "FeaturedGrid"
  | "FeaturedCategories"
  | "TrustStrip"
  | "BrandStory"
  | "FaqPreview"
  | "NewsletterSection"
  | "ProductCard"
  | "PdpMediaGallery"
  | "BookingSlotPicker";

export const STOREFRONT_SLOT_NAMES = [
  "PromoBar", "Header", "Footer", "HeroSection", "FeaturedGrid", "FeaturedCategories",
  "TrustStrip", "BrandStory", "FaqPreview", "NewsletterSection", "ProductCard",
  "PdpMediaGallery", "BookingSlotPicker",
] as const satisfies readonly StorefrontSlotName[];

