"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import { useCart } from "@/providers/cart-provider";
import { formatMoney } from "@/modules/pricing/calculator";
import { storeConfig } from "@/config/store.config";

export function CartDrawer() {
  const t = useTranslations("Cart");
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  const { isCartDrawerOpen, closeCartDrawer, items, subtotalInCents, updateItem, removeItem } = useCart();

  const freeShippingThreshold = storeConfig.merch.freeShippingThresholdInCents;
  const progressPercent = Math.min((subtotalInCents / freeShippingThreshold) * 100, 100);
  const amountLeftInCents = Math.max(freeShippingThreshold - subtotalInCents, 0);

  if (!isCartDrawerOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" data-testid="cart-drawer">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-zinc-900/50 backdrop-blur-xs transition-opacity"
        onClick={closeCartDrawer}
      />

      <div className="fixed inset-y-0 right-0 flex max-w-full pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4">
            <h2 className="text-lg font-bold text-zinc-900">{t("title")}</h2>
            <button
              type="button"
              onClick={closeCartDrawer}
              aria-label="Close cart drawer"
              className="rounded-md p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600"
            >
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Free Shipping Bar */}
          <div className="border-b border-zinc-100 bg-zinc-50 px-6 py-3">
            <div className="flex justify-between text-xs font-medium text-zinc-700">
              <span>{t("freeShipping")}</span>
              <span>
                {amountLeftInCents > 0
                  ? `${formatMoney(amountLeftInCents, "USD", locale)} ${t("away")}`
                  : t("unlockedFreeShipping")}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Items */}
          <div className="flex-1 overflow-y-auto px-6 py-4">
            {items.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center py-12">
                <p className="text-sm font-medium text-zinc-600">{t("empty")}</p>
                <div className="mt-4 flex gap-3">
                  <button
                    type="button"
                    onClick={closeCartDrawer}
                    className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                  >
                    {t("continueShopping")}
                  </button>
                  <Link
                    href={`/${locale}/cart`}
                    onClick={closeCartDrawer}
                    className="rounded-md border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
                  >
                    {t("viewFullCart")}
                  </Link>
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-zinc-200">
                {items.map((item) => (
                  <li key={item.id} className="flex py-4">
                    <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-zinc-100 text-xs font-bold text-zinc-500">
                      {item.title.charAt(0)}
                    </div>
                    <div className="ml-4 flex flex-1 flex-col">
                      <div className="flex justify-between text-sm font-semibold text-zinc-900">
                        <h3>{item.title}</h3>
                        <p className="ml-4">
                          {formatMoney(
                            (item.unitPriceInCents + (item.optionsDeltaInCents ?? 0)) * item.quantity,
                            "USD",
                            locale
                          )}
                        </p>
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-500">{item.variantName}</p>
                      {/* Purchase-time customizations (ISS-115), display-only */}
                      {(item.optionSummaries ?? []).length > 0 && (
                        <div className="mt-1 space-y-0.5">
                          {(item.optionSummaries ?? []).map((option) => (
                            <p
                              key={`${item.id}-${option.name}`}
                              className="text-xs text-zinc-600"
                            >
                              {option.name}: {option.label}
                              {option.priceDeltaInCents > 0 && (
                                <span className="ml-1 font-semibold text-emerald-700">
                                  +{formatMoney(option.priceDeltaInCents, "USD", locale)}
                                </span>
                              )}
                            </p>
                          ))}
                        </div>
                      )}
                      <div className="mt-2 flex items-center justify-between text-xs">
                        <div className="flex items-center rounded border border-zinc-200">
                          <button
                            type="button"
                            onClick={() => updateItem(item.id, item.quantity - 1)}
                            className="px-2 py-0.5 text-zinc-600 hover:bg-zinc-100"
                          >
                            -
                          </button>
                          <span className="px-2 py-0.5 font-medium text-zinc-900">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => updateItem(item.id, item.quantity + 1)}
                            className="px-2 py-0.5 text-zinc-600 hover:bg-zinc-100"
                          >
                            +
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          className="font-medium text-red-600 hover:text-red-500"
                        >
                          {t("remove")}
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Footer */}
          <div className="border-t border-zinc-200 px-6 py-4 bg-zinc-50">
            <div className="flex justify-between text-base font-bold text-zinc-900">
              <p>{t("subtotal")}</p>
              <p>{formatMoney(subtotalInCents, "USD", locale)}</p>
            </div>
            <p className="mt-1 text-xs text-zinc-500">{t("shippingTaxes")}</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Link
                href={`/${locale}/cart`}
                onClick={closeCartDrawer}
                className="flex items-center justify-center rounded-md border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-800 hover:bg-zinc-50"
              >
                {t("viewFullCart")}
              </Link>
              <Link
                href={`/${locale}/checkout`}
                onClick={closeCartDrawer}
                className="flex items-center justify-center rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-zinc-800"
              >
                {t("checkout")}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
