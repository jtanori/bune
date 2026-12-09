/** Navigation is configuration, not a visual token or store policy. */
export interface FooterNavigationLink {
  /** Untranslated fallback used by theme slot consumers. */
  label: string;
  /** Resolves footer copy through the `Navigation` catalog. */
  labelKey: string;
  href: string;
}

export interface NavigationConfig {
  headerLinks: { label: string; href: string }[];
  footerShopLinks: FooterNavigationLink[];
  footerCompanyLinks: FooterNavigationLink[];
  footerLegalLinks: FooterNavigationLink[];
}

export const navigationConfig: NavigationConfig = {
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
      // ISS-164: the runbook's "post a status update" step has to point at a
      // page customers can reach. Placed first so it is the easiest link to
      // find when someone is already worried.
      label: "Service status",
      labelKey: "footerLinks.zServiceStatus",
      href: "/status",
    },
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
};
