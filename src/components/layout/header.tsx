"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useParams, useRouter } from "next/navigation";
import { useCart } from "@/providers/cart-provider";
import { storeConfig } from "@/config/store.config";
import { AccountPopover, HeaderUser } from "@/components/account/account-popover";
import { BrandLogo } from "./brand-logo";
import { PromoBar } from "./promo-bar";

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
    <header className="sticky top-0 z-40 w-full border-b border-zinc-200 bg-white/90 backdrop-blur-md">
      <PromoBar />
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Left: [logo/branding] */}
        <div className="flex flex-shrink-0 items-center">
          <BrandLogo locale={locale} />
        </div>

        {/* Center: [menu] */}
        <nav className="hidden md:flex md:items-center md:gap-8">
          <Link
            href={`/${locale}`}
            className="text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-900"
          >
            {t("store")}
          </Link>
          <Link
            href={`/${locale}/catalog`}
            className="text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-900"
          >
            {t("catalog")}
          </Link>
          <Link
            href={`/${locale}/about`}
            className="text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-900"
          >
            {t("about")}
          </Link>
          <Link
            href={`/${locale}/faq`}
            className="text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-900"
          >
            {t("faq")}
          </Link>
          <Link
            href={`/${locale}/contact`}
            className="text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-900"
          >
            {t("contact")}
          </Link>
          {((user?.role === "admin" || user?.role === "collaborator") || user?.role === "collaborator") && (
            <Link
              href={`/${locale}/admin`}
              className="text-sm font-semibold text-emerald-700 transition-colors hover:text-emerald-900"
            >
              {t("admin")}
            </Link>
          )}
        </nav>

        {/* Right: [search + locale + cart + account] */}
        <div className="flex items-center gap-3">
          {storeConfig.features.enableSearch && (
            <button
              type="button"
              onClick={() => setIsSearchOpen(!isSearchOpen)}
              className="rounded-full p-2 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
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
            className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
          >
            {otherLocale === "en" ? "EN" : "ES-MX"}
          </Link>

          {storeConfig.features.enableCartDrawer ? (
            <button
              type="button"
              onClick={openCartDrawer}
              data-testid="cart-drawer-trigger"
              className="group relative flex items-center gap-1.5 rounded-full bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-200"
              aria-label={t("cart")}
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
              </svg>
              <span>{t("cart")}</span>
              {itemCount > 0 && (
                <span className="ml-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-zinc-900 text-[10px] font-bold text-white">
                  {itemCount}
                </span>
              )}
            </button>
          ) : (
            <Link
              href={`/${locale}/cart`}
              className="rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              {t("cart")}
            </Link>
          )}

          {storeConfig.features.enableAccountPopover ? (
            <AccountPopover user={user} locale={locale} />
          ) : (
            <Link href={`/${locale}/login`} className="text-sm font-medium text-zinc-600 hover:text-zinc-900">
              {t("login")}
            </Link>
          )}

          {/* Mobile Hamburger */}
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="rounded-md p-2 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 md:hidden"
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
        <div className="border-t border-zinc-200 bg-zinc-50 px-4 py-3">
          <form onSubmit={handleSearchSubmit} className="mx-auto flex max-w-3xl gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("searchPlaceholder")}
              className="flex-1 rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              autoFocus
            />
            <button
              type="submit"
              className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800"
            >
              {t("searchButton")}
            </button>
          </form>
        </div>
      )}

      {/* Mobile Drawer Menu */}
      {isMobileMenuOpen && (
        <div className="border-t border-zinc-200 bg-white px-4 py-4 md:hidden">
          <nav className="flex flex-col space-y-3">
            {storeConfig.navigation.headerLinks.map((link) => (
              <Link
                key={link.href}
                href={`/${locale}${link.href === "/" ? "" : link.href}`}
                className="text-sm font-medium text-zinc-700 hover:text-zinc-900"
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
