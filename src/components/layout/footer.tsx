"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import type { LegalIdentity } from "@/modules/compliance/types";
import { brandConfig } from "@/config/brand";
import { navigationConfig } from "@/config/navigation";
import { BrandLogo } from "./brand-logo";
import { CookiePreferencesButton } from "@/components/consent/cookie-preferences-button";

export function Footer({ legalIdentity }: { legalIdentity: LegalIdentity }) {
  const t = useTranslations("Navigation");
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  // Literal keys keep the i18n scanner exhaustive (no dynamic key lookups).
  const footerLinkLabels: Record<string, string> = {
    "footerLinks.allProducts": t("footerLinks.allProducts"),
    "footerLinks.televisions": t("footerLinks.televisions"),
    "footerLinks.digitalGoods": t("footerLinks.digitalGoods"),
    "footerLinks.myAccount": t("footerLinks.myAccount"),
    "footerLinks.shoppingCart": t("footerLinks.shoppingCart"),
    "footerLinks.aboutUs": t("footerLinks.aboutUs"),
    "footerLinks.contactUs": t("footerLinks.contactUs"),
    "footerLinks.faq": t("footerLinks.faq"),
    "footerLinks.shippingReturns": t("footerLinks.shippingReturns"),
    "footerLinks.termsOfService": t("footerLinks.termsOfService"),
    "footerLinks.privacyPolicy": t("footerLinks.privacyPolicy"),
    "footerLinks.cookiePolicy": t("footerLinks.cookiePolicy"),
    "footerLinks.refunds": t("footerLinks.refunds"),
    "footerLinks.accessibility": t("footerLinks.accessibility"),
    "footerLinks.zServiceStatus": t("footerLinks.zServiceStatus"),
  };

  const groups = [
    { title: t("footerShop"), links: navigationConfig.footerShopLinks },
    { title: t("footerCompany"), links: navigationConfig.footerCompanyLinks },
    { title: t("footerLegal"), links: navigationConfig.footerLegalLinks },
  ];
  return (
    <footer className="bg-surface-inverse text-fg-inverse [&_:focus-visible]:outline-fg-inverse">
      <div className="mx-auto max-w-page px-4 py-8 sm:px-8 lg:px-16 xl:px-20">
        <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
          <div className="col-span-2 space-y-3 md:col-span-1">
            <BrandLogo locale={locale} inverse />
            <p className="text-xs text-fg-inverse/80">{t("footerTagline")}</p>
            <div
              data-testid="legal-identity"
              className="space-y-1 break-words text-2xs text-fg-inverse/80"
            >
              <p>{legalIdentity.legalName || t("legalIdentityPending")}</p>
              <p>{legalIdentity.address}</p>
              <p>{legalIdentity.contactEmail}</p>
              <p>{legalIdentity.phone}</p>
            </div>
          </div>
          {groups.map(({ title, links }) => (
            <div key={title}>
              <h3 className="text-sm font-bold">{title}</h3>
              <ul className="mt-2 text-2xs text-fg-inverse/80">
                {links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={`/${locale}${link.href}`}
                      className="inline-flex min-h-6 items-center py-1 hover:text-fg-inverse hover:underline"
                    >
                      {footerLinkLabels[link.labelKey] ?? link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-fg-inverse/20 pt-4 text-2xs text-fg-inverse/80">
          <p>{t("footerCopyright", { year: new Date().getFullYear(), brand: brandConfig.name })}</p>
          <CookiePreferencesButton footerLabel={t("manageCookies")} />
        </div>
      </div>
    </footer>
  );
}
