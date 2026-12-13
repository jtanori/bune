"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import { useCart } from "@/providers/cart-provider";
import { featureFlags } from "@/config/features";
import { can } from "@/modules/auth/permissions";
import { AccountPopover, type HeaderUser } from "@/components/account/account-popover";
import { IconButton } from "@/components/ui/icon-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { BrandLogo } from "./brand-logo";

export function Header({ user }: { user: HeaderUser | null }) {
  const t = useTranslations("Navigation");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const otherLocale = locale === "en" ? "es-MX" : "en";
  const { itemCount, openCartDrawer } = useCart();
  const [menu, setMenu] = useState<"nav" | "search" | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);

  const links = [
    { label: t("home"), path: "" },
    { label: t("catalog"), path: "/catalog" },
    { label: t("about"), path: "/about" },
    { label: t("faq"), path: "/faq" },
    { label: t("contact"), path: "/contact" },
    ...(can(user?.role, "portal:access") ? [{ label: t("admin"), path: "/admin" }] : []),
  ];
  const navigation = links.map(({ label, path }) => {
    const href = `/${locale}${path}`;
    const current = pathname === href;
    return (
      <Link
        key={path}
        href={href}
        onClick={() => setMenu(null)}
        aria-current={current ? "page" : undefined}
        className={cn(
          "inline-flex items-center border-b-2 py-2 text-sm font-semibold transition-colors hover:text-fg-link lg:h-full lg:text-xs xl:text-sm",
          current ? "border-brand-accent text-fg-link" : "border-transparent text-fg-nav",
        )}
      >
        {label}
      </Link>
    );
  });

  return (
    <header
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !menu) return;
        (menu === "nav" ? menuTrigger : searchTrigger).current?.focus();
        setMenu(null);
      }}
      className="sticky top-0 z-sticky w-full border-b border-border-subtle bg-surface-nav/95 backdrop-blur-md"
    >
      <div className="mx-auto flex h-header max-w-page items-center justify-between gap-1 px-4 sm:px-8 lg:px-16 xl:px-20">
        <BrandLogo locale={locale} />
        <nav className="hidden h-full items-center lg:flex lg:gap-5 xl:gap-8">{navigation}</nav>
        <div className="flex items-center sm:gap-2">
          <Link
            href={`/${otherLocale}`}
            aria-label={t("switchLocale")}
            className="rounded-control px-1 py-2 text-2xs font-semibold text-fg-muted hover:text-fg-link sm:px-2"
          >
            {otherLocale === "en" ? (
              "EN"
            ) : (
              <>
                ES<span className="hidden sm:inline">-MX</span>
              </>
            )}
          </Link>
          {featureFlags.enableSearch && (
            <IconButton
              ref={searchTrigger}
              onClick={() => setMenu(menu === "search" ? null : "search")}
              aria-expanded={menu === "search"}
              aria-label={t("searchButton")}
              data-testid="search-trigger"
              className="max-sm:h-8"
            >
              <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.8}
                  d="m21 21-5.5-5.5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z"
                />
              </svg>
            </IconButton>
          )}
          {featureFlags.enableAccountPopover ? (
            <AccountPopover user={user} locale={locale} />
          ) : (
            <Link href={`/${locale}/login`} className="text-xs font-semibold text-fg-link">
              {t("login")}
            </Link>
          )}
          {featureFlags.enableCartDrawer ? (
            <IconButton
              onClick={openCartDrawer}
              data-testid="cart-drawer-trigger"
              className="relative max-sm:h-8"
              aria-label={itemCount > 0 ? `${t("cart")} (${itemCount})` : t("cart")}
            >
              <svg className="h-full w-full" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.8}
                  d="M2 3h3l2.8 12.2a1 1 0 0 0 1 .8H18a1 1 0 0 0 1-.8L21 7H6M10 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0Zm9 0a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z"
                />
              </svg>
              {itemCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-pill bg-brand-accent px-1 text-3xs font-bold text-brand-accent-fg">
                  {itemCount}
                </span>
              )}
            </IconButton>
          ) : (
            <Link href={`/${locale}/cart`} className="text-xs font-semibold text-fg-link">
              {t("cart")}
            </Link>
          )}
          <IconButton
            ref={menuTrigger}
            onClick={() => setMenu(menu === "nav" ? null : "nav")}
            aria-expanded={menu === "nav"}
            className="max-sm:h-8 lg:hidden"
            aria-label={t("menu")}
          >
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeWidth={2}
                d={menu === "nav" ? "M5 5l14 14M5 19 19 5" : "M3 6h18M3 12h18M3 18h18"}
              />
            </svg>
          </IconButton>
        </div>
      </div>
      {menu === "search" && (
        <div className="border-t border-border-subtle bg-surface-sunken px-4 py-3">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setMenu(null);
              router.push(`/${locale}/catalog?q=${encodeURIComponent(searchQuery.trim())}`);
            }}
            className="mx-auto flex max-w-3xl gap-2"
          >
            <Input
              type="search"
              name="q"
              maxLength={100}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={t("searchPlaceholder")}
              placeholder={t("searchPlaceholder")}
              className="min-w-0 flex-1"
              autoFocus
            />
            <Button type="submit">{t("searchButton")}</Button>
          </form>
        </div>
      )}
      {menu === "nav" && (
        <nav className="flex flex-col items-start border-t border-border-subtle bg-surface-nav px-4 py-3 lg:hidden">
          {navigation}
        </nav>
      )}
    </header>
  );
}
