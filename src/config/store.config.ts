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
  inventory: {
    /**
     * Available stock at or below this threshold triggers the low-stock
     * highlight on the admin inventory/dashboard surfaces (ISS-117 DASH-P1-AC-04).
     * Kept here (not hardcoded) so each merchant deploy can tune it.
     */
    lowStockThreshold: number;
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
    footerShopLinks: FooterNavigationLink[];
    footerCompanyLinks: FooterNavigationLink[];
    footerLegalLinks: FooterNavigationLink[];
  };
}

/**
 * `label` remains the untranslated fallback used by theme slot consumers.
 * `labelKey` resolves footer copy through the `Navigation` catalog.
 */
export interface FooterNavigationLink {
  label: string;
  labelKey: string;
  href: string;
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
  inventory: {
    lowStockThreshold: 5,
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
      { label: "All Products", labelKey: "footerLinks.allProducts", href: "/catalog" },
      { label: "Apparel", labelKey: "footerLinks.apparel", href: "/catalog?category=apparel" },
      {
        label: "Digital Goods",
        labelKey: "footerLinks.digitalGoods",
        href: "/catalog?category=apparel&q=digital",
      },
      { label: "My Account", labelKey: "footerLinks.myAccount", href: "/account" },
      { label: "Shopping Cart", labelKey: "footerLinks.shoppingCart", href: "/cart" },
    ],
    footerCompanyLinks: [
      { label: "About Us", labelKey: "footerLinks.aboutUs", href: "/about" },
      { label: "Contact Us", labelKey: "footerLinks.contactUs", href: "/contact" },
      { label: "FAQ", labelKey: "footerLinks.faq", href: "/faq" },
      {
        label: "Shipping & Returns",
        labelKey: "footerLinks.shippingReturns",
        href: "/shipping",
      },
    ],
    footerLegalLinks: [
      {
        label: "Terms of Service",
        labelKey: "footerLinks.termsOfService",
        href: "/terms",
      },
      {
        label: "Privacy Policy",
        labelKey: "footerLinks.privacyPolicy",
        href: "/privacy",
      },
      { label: "Cookie Policy", labelKey: "footerLinks.cookiePolicy", href: "/cookies" },
      { label: "Returns & Refunds", labelKey: "footerLinks.refunds", href: "/refunds" },
      { label: "Accessibility", labelKey: "footerLinks.accessibility", href: "/accessibility" },
    ],
  },
};

export const activeThemeConfig = {
  activeTheme: "minimal-mono" as const,
  allowRuntimeThemePreview: true,
  /** Bundled packs activated at server start; THEME_PACKS env overrides this for tests. */
  themePacks: [] as string[],
};
