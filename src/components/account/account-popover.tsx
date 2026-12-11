"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { can } from "@/modules/auth/permissions";
import { logoutAction } from "@/app/actions/auth";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";

export interface HeaderUser {
  id?: string;
  email: string;
  role: string;
  name?: string | null;
}

interface AccountPopoverProps {
  user: HeaderUser | null;
  locale: string;
}

export function AccountPopover({ user, locale }: AccountPopoverProps) {
  const t = useTranslations("Auth");
  const [isOpen, setIsOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (!user) {
    return (
      <>
        <Button asChild variant="primary" size="sm" className="hidden xl:inline-flex">
          <Link href={`/${locale}/login`}>{t("signInButton")}</Link>
        </Button>
        <Link
          href={`/${locale}/login`}
          aria-label={t("signInButton")}
          className="inline-flex h-control-md aspect-square items-center justify-center rounded-control border border-border-subtle text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg-default xl:hidden"
        >
          <svg
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
            />
          </svg>
        </Link>
      </>
    );
  }

  const displayName = user.name || user.email.split("@")[0] || "User";
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div className="relative" ref={popoverRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Account menu"
        data-testid="account-popover-trigger"
        className="flex items-center gap-2 rounded-pill border-control border-border-subtle p-1 text-fg-muted transition-colors duration-fast hover:bg-surface-hover hover:text-fg-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
      >
        <span className="flex h-avatar-sm w-avatar-sm items-center justify-center rounded-pill bg-surface-inverse text-xs font-semibold text-fg-inverse">
          {initial}
        </span>
      </button>

      {isOpen && (
        <div
          data-testid="account-popover-menu"
          className={cn(
            "absolute right-0 z-overlay mt-2 w-60 rounded-overlay border-control border-border-subtle",
            "bg-surface-elevated py-2 shadow-overlay",
          )}
        >
          <div className="border-b-control border-border-subtle px-page-x py-3">
            <p className="truncate text-sm font-semibold capitalize text-fg-default">
              {displayName}
            </p>
            <p className="truncate text-xs text-fg-muted">{user.email}</p>
          </div>
          <div className="flex flex-col py-1">
            <Link
              href={`/${locale}/account`}
              className="block px-page-x py-2 text-sm text-fg-default hover:bg-surface-hover"
              onClick={() => setIsOpen(false)}
            >
              {t("accountLink")}
            </Link>
            {can(user.role, "portal:access") && (
              <Link
                href={`/${locale}/admin`}
                className="block px-page-x py-2 text-sm font-medium text-fg-link hover:bg-surface-hover"
                onClick={() => setIsOpen(false)}
              >
                {t("adminLink")}
              </Link>
            )}
            <Link
              href={`/${locale}/contact`}
              className="block px-page-x py-2 text-sm text-fg-default hover:bg-surface-hover"
              onClick={() => setIsOpen(false)}
            >
              {t("helpLink")}
            </Link>
          </div>
          <div className="border-t-control border-border-subtle pt-1">
            <form action={logoutAction}>
              <button
                type="submit"
                className="block w-full px-page-x py-2 text-left text-sm text-status-error hover:bg-surface-hover"
              >
                {t("logout")}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
