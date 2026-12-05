"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import type { LegalIdentity } from "@/modules/compliance/types";
import { storeConfig } from "@/config/store.config";
import { useCookieConsent } from "@/providers/cookie-consent-provider";

export function Footer({ legalIdentity }: { legalIdentity: LegalIdentity }) {
  const t = useTranslations("Navigation");
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  const { openPreferences } = useCookieConsent();
  // Literal keys keep the i18n scanner exhaustive (no dynamic key lookups).
  const footerLinkLabels: Record<string, string> = {
    "footerLinks.allProducts": t("footerLinks.allProducts"),
    "footerLinks.apparel": t("footerLinks.apparel"),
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
  };

  return (
    <footer className="border-t border-zinc-200 bg-white pt-12 pb-8">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          {/* Brand */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-zinc-900 text-sm font-bold text-white">
                {storeConfig.brand.name.charAt(0)}
              </span>
              <span className="text-lg font-bold tracking-tight text-zinc-900">
                {storeConfig.brand.name}
              </span>
            </div>
            <p className="text-sm text-zinc-500">{t("footerTagline")}</p>
            <div data-testid="legal-identity" className="space-y-1 text-sm text-zinc-500">
              <p>{legalIdentity.legalName || t("legalIdentityPending")}</p>
              <p>{legalIdentity.address}</p>
              <p>{legalIdentity.contactEmail}</p>
              <p>{legalIdentity.phone}</p>
            </div>
          </div>

          {/* Shop Links */}
          <div>
            <h3 className="text-sm font-semibold text-zinc-900">{t("footerShop")}</h3>
            <ul className="mt-4 space-y-3">
              {storeConfig.navigation.footerShopLinks.map((link) => (
                <li key={link.href}>
                  <Link href={`/${locale}${link.href}`} className="text-sm text-zinc-500 hover:text-zinc-900">
                    {footerLinkLabels[link.labelKey] ?? link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Company Links */}
          <div>
            <h3 className="text-sm font-semibold text-zinc-900">{t("footerCompany")}</h3>
            <ul className="mt-4 space-y-3">
              {storeConfig.navigation.footerCompanyLinks.map((link) => (
                <li key={link.href}>
                  <Link href={`/${locale}${link.href}`} className="text-sm text-zinc-500 hover:text-zinc-900">
                    {footerLinkLabels[link.labelKey] ?? link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Legal Links */}
          <div>
            <h3 className="text-sm font-semibold text-zinc-900">{t("footerLegal")}</h3>
            <ul className="mt-4 space-y-3">
              {storeConfig.navigation.footerLegalLinks.map((link) => (
                <li key={link.href}>
                  <Link href={`/${locale}${link.href}`} className="text-sm text-zinc-500 hover:text-zinc-900">
                    {footerLinkLabels[link.labelKey] ?? link.label}
                  </Link>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={openPreferences}
                  className="text-sm font-medium text-zinc-500 hover:text-zinc-900"
                >
                  {t("manageCookies")}
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between border-t border-zinc-200 pt-8 sm:flex-row">
          <p className="text-xs text-zinc-500">
            {t("footerCopyright", {
              year: new Date().getFullYear(),
              brand: storeConfig.brand.name,
            })}
          </p>
          <div className="mt-4 flex space-x-4 sm:mt-0">
            {storeConfig.merch.supportedPaymentBadges.map((badge) => (
              <span key={badge} className="text-xs font-medium text-zinc-400">
                {badge}
              </span>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
