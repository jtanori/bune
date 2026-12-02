"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { logoutAction } from "@/app/actions/auth";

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
      <Link
        href={`/${locale}/login`}
        className="rounded-md bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-zinc-800"
      >
        {t("signInButton")}
      </Link>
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
        className="flex items-center gap-2 rounded-full border border-zinc-200 p-1 text-zinc-700 transition hover:bg-zinc-100"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-900 text-xs font-bold text-white">
          {initial}
        </span>
      </button>

      {isOpen && (
        <div
          data-testid="account-popover-menu"
          className="absolute right-0 mt-2 w-60 rounded-xl border border-zinc-200 bg-white py-2 shadow-xl z-50"
        >
          <div className="border-b border-zinc-100 px-4 py-3">
            <p className="text-sm font-semibold text-zinc-900 capitalize">{displayName}</p>
            <p className="truncate text-xs text-zinc-500">{user.email}</p>
          </div>
          <div className="py-1">
            <Link
              href={`/${locale}/account`}
              className="block px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-50"
              onClick={() => setIsOpen(false)}
            >
              {t("accountLink")}
            </Link>
            {((user.role === "admin" || user.role === "collaborator") || user.role === "collaborator") && (
              <Link
                href={`/${locale}/admin`}
                className="block px-4 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-50"
                onClick={() => setIsOpen(false)}
              >
                {t("adminLink")}
              </Link>
            )}
            <Link
              href={`/${locale}/contact`}
              className="block px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-50"
              onClick={() => setIsOpen(false)}
            >
              {t("helpLink")}
            </Link>
          </div>
          <div className="border-t border-zinc-100 pt-1">
            <form action={logoutAction}>
              <button
                type="submit"
                className="block w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50"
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
