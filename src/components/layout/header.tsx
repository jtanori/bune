"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useParams, useRouter } from "next/navigation";
import { useCart } from "@/providers/cart-provider";
import { featureFlags } from "@/config/features";
import { navigationConfig } from "@/config/navigation";
import { can } from "@/modules/auth/permissions";
import { AccountPopover, HeaderUser } from "@/components/account/account-popover";
import { BrandLogo } from "./brand-logo";

export function Header({ user }: { user: HeaderUser | null }) {
  const t = useTranslations("Navigation");
  const params = useParams();
  const router = useRouter();
  const locale = (params?.locale as string) || "en";
  const otherLocale = locale === "en" ? "es-MX" : "en";
  const { itemCount, openCartDrawer } = useCart();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSearchOpen(false);
    router.push(`/${locale}/catalog?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border-subtle bg-surface-card/90 backdrop-blur-md">
      <div className="mx-auto flex h-header max-w-page items-center justify-between px-page-x">
        {/* Left: [logo/branding] */}
        <div className="flex flex-shrink-0 items-center">
          <BrandLogo locale={locale} />
        </div>

        {/* Center: [menu] */}
        <nav className="hidden md:flex md:items-center md:gap-8">
          <Link
            href={`/${locale}`}
            className="text-sm font-medium text-fg-muted transition-colors hover:text-fg-default"
          >
            {t("store")}
          </Link>
          <Link
            href={`/${locale}/catalog`}
            className="text-sm font-medium text-fg-muted transition-colors hover:text-fg-default"
          >
            {t("catalog")}
          </Link>
          <Link
            href={`/${locale}/about`}
            className="text-sm font-medium text-fg-muted transition-colors hover:text-fg-default"
          >
            {t("about")}
          </Link>
          <Link
            href={`/${locale}/faq`}
            className="text-sm font-medium text-fg-muted transition-colors hover:text-fg-default"
          >
            {t("faq")}
          </Link>
          <Link
            href={`/${locale}/contact`}
            className="text-sm font-medium text-fg-muted transition-colors hover:text-fg-default"
          >
            {t("contact")}
          </Link>
          {can(user?.role, "portal:access") && (
            <Link
              href={`/${locale}/admin`}
              className="text-sm font-semibold text-status-success transition-colors hover:text-status-success"
            >
              {t("admin")}
            </Link>
          )}
        </nav>

        {/* Right: [search + locale + cart + account] */}
        <div className="flex items-center gap-3">
          {featureFlags.enableSearch && (
            <button
              type="button"
              onClick={() => setIsSearchOpen(!isSearchOpen)}
              className="rounded-pill p-2 text-fg-muted hover:bg-surface-hover hover:text-fg-default"
              aria-label={t("searchButton")}
              data-testid="search-trigger"
            >
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </button>
          )}

          <Link
            href={`/${otherLocale}`}
            aria-label={t("switchLocale")}
            className="rounded-control border border-border-subtle px-2.5 py-1 text-xs font-semibold text-fg-default hover:bg-surface-hover"
          >
            {otherLocale === "en" ? "EN" : "ES-MX"}
          </Link>

          {featureFlags.enableCartDrawer ? (
            <button
              type="button"
              onClick={openCartDrawer}
              data-testid="cart-drawer-trigger"
              className="group relative flex items-center gap-1.5 rounded-pill bg-surface-sunken px-3 py-1.5 text-xs font-semibold text-fg-default hover:bg-surface-hover"
              aria-label={t("cart")}
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
              </svg>
              <span>{t("cart")}</span>
              {itemCount > 0 && (
                <span className="ml-0.5 flex h-5 w-5 items-center justify-center rounded-pill bg-brand-primary text-2xs font-bold text-fg-on-brand">
                  {itemCount}
                </span>
              )}
            </button>
          ) : (
            <Link
              href={`/${locale}/cart`}
              className="rounded-control bg-brand-primary px-3 py-1.5 text-xs font-semibold text-fg-on-brand hover:bg-brand-primary-hover"
            >
              {t("cart")}
            </Link>
          )}

          {featureFlags.enableAccountPopover ? (
            <AccountPopover user={user} locale={locale} />
          ) : (
            <Link href={`/${locale}/login`} className="text-sm font-medium text-fg-muted hover:text-fg-default">
              {t("login")}
            </Link>
          )}

          {/* Mobile Hamburger */}
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="rounded-control p-2 text-fg-muted hover:bg-surface-hover hover:text-fg-default md:hidden"
            aria-label="Toggle Menu"
          >
            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>
      </div>

      {/* Expandable Search Bar */}
      {isSearchOpen && (
        <div className="border-t border-border-subtle bg-surface-muted px-4 py-3">
          <form onSubmit={handleSearchSubmit} className="mx-auto flex max-w-3xl gap-2">
            <input
              type="search"
              name="q"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("searchPlaceholder")}
              className="flex-1 rounded-control border border-border-default bg-surface-card px-3.5 py-2 text-base text-fg-default focus:border-brand-primary focus:outline-none sm:text-sm"
              autoFocus
            />
            <button
              type="submit"
              className="rounded-control bg-brand-primary px-4 py-2 text-sm font-semibold text-fg-on-brand hover:bg-brand-primary-hover"
            >
              {t("searchButton")}
            </button>
          </form>
        </div>
      )}

      {/* Mobile Drawer Menu */}
      {isMobileMenuOpen && (
        <div className="border-t border-border-subtle bg-surface-card px-4 py-4 md:hidden">
          <nav className="flex flex-col space-y-3">
            {navigationConfig.headerLinks.map((link) => (
              <Link
                key={link.href}
                href={`/${locale}${link.href === "/" ? "" : link.href}`}
                className="text-sm font-medium text-fg-default hover:text-fg-default"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}
