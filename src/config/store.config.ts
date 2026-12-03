export interface StoreConfig {
  brand: {
    name: string;
    tagline: string;
    email: string;
    phone: string;
    address: string;
    socials: { label: string; url: string }[];
  };
  merch: {
    freeShippingThresholdInCents: number;
    returnWindowDays: number;
    supportedPaymentBadges: string[];
  };
  features: {
    enablePromoBar: boolean;
    enableSearch: boolean;
    enableCookieBanner: boolean;
    enableAccountPopover: boolean;
    enableCartDrawer: boolean;
    enableNewsletter: boolean;
  };
  navigation: {
    headerLinks: { label: string; href: string }[];
    footerShopLinks: { label: string; href: string }[];
    footerCompanyLinks: { label: string; href: string }[];
    footerLegalLinks: { label: string; href: string }[];
  };
}

export const storeConfig: StoreConfig = {
  brand: {
    name: "Commerce Starter",
    tagline: "Production-ready modular e-commerce",
    email: "support@commerce-starter.dev",
    phone: "+1 (555) 000-0000",
    address: "123 Architecture Ave, Suite 400, Austin, TX 78701",
    socials: [
      { label: "Twitter", url: "https://twitter.com" },
      { label: "GitHub", url: "https://github.com" },
      { label: "LinkedIn", url: "https://linkedin.com" },
    ],
  },
  merch: {
    freeShippingThresholdInCents: 10000,
    returnWindowDays: 30,
    supportedPaymentBadges: ["Visa", "Mastercard", "Stripe", "Conekta", "OXXO"],
  },
  features: {
    enablePromoBar: true,
    enableSearch: true,
    enableCookieBanner: true,
    enableAccountPopover: true,
    enableCartDrawer: true,
    enableNewsletter: true,
  },
  navigation: {
    headerLinks: [
      { label: "Home", href: "/" },
      { label: "Catalog", href: "/catalog" },
      { label: "About", href: "/about" },
      { label: "FAQ", href: "/faq" },
      { label: "Contact", href: "/contact" },
    ],
    footerShopLinks: [
      { label: "All Products", href: "/catalog" },
      { label: "Apparel", href: "/catalog?category=apparel" },
      { label: "Digital Goods", href: "/catalog?category=apparel&q=digital" },
      { label: "My Account", href: "/account" },
      { label: "Shopping Cart", href: "/cart" },
    ],
    footerCompanyLinks: [
      { label: "About Us", href: "/about" },
      { label: "Contact Us", href: "/contact" },
      { label: "FAQ", href: "/faq" },
      { label: "Shipping & Returns", href: "/shipping" },
    ],
    footerLegalLinks: [
      { label: "Terms of Service", href: "/terms" },
      { label: "Privacy Policy", href: "/privacy" },
      { label: "Cookie Policy", href: "/cookies" },
    ],
  },
};

export const activeThemeConfig = {
  activeTheme: "minimal-mono" as const,
  allowRuntimeThemePreview: true,
  /** Bundled packs activated at server start; THEME_PACKS env overrides this for tests. */
  themePacks: [] as string[],
};
