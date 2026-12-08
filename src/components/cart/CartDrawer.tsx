"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import { useCart } from "@/providers/cart-provider";
import { formatMoney } from "@/modules/pricing/calculator";
import { storeConfig } from "@/config/store.config";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { CartEmptyState } from "@/components/cart/cart-empty-state";

export function CartDrawer() {
  const t = useTranslations("Cart");
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  const {
    isCartDrawerOpen,
    closeCartDrawer,
    items,
    subtotalInCents,
    updateItem,
    removeItem,
    drawerReturnFocusRef,
  } = useCart();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!isCartDrawerOpen) return;
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;

    const activeElement = document.activeElement;
    const previouslyFocused =
      drawerReturnFocusRef.current ?? (activeElement instanceof HTMLElement ? activeElement : null);
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-cart-drawer-close]")?.focus();

    return () => {
      if (dialog.open) dialog.close();
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
      drawerReturnFocusRef.current = null;
    };
  }, [isCartDrawerOpen, drawerReturnFocusRef]);

  const freeShippingThreshold = storeConfig.merch.freeShippingThresholdInCents;
  const progressPercent = Math.min((subtotalInCents / freeShippingThreshold) * 100, 100);
  const amountLeftInCents = Math.max(freeShippingThreshold - subtotalInCents, 0);

  if (!isCartDrawerOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      className="fixed inset-0 z-50 m-0 h-dvh w-screen max-h-none max-w-none overflow-hidden border-0 bg-transparent p-0"
      data-testid="cart-drawer"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      onCancel={(event) => {
        event.preventDefault();
        closeCartDrawer();
      }}
    >
      <button
        type="button"
        className="absolute inset-0 border-0 bg-overlay-backdrop/50 p-0 backdrop-blur-xs transition-opacity"
        onClick={closeCartDrawer}
        aria-label={t("closeBackdrop")}
        tabIndex={-1}
      />

      <div className="fixed inset-y-0 right-0 flex max-w-full pl-10">
        <div
          className="flex w-screen max-w-dialog-md flex-col bg-surface-card shadow-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cart-drawer-title"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border-subtle px-6 py-4">
            <h2 id="cart-drawer-title" className="text-lg font-bold text-fg-default">{t("title")}</h2>
            <IconButton type="button" onClick={closeCartDrawer} aria-label={t("close")} data-cart-drawer-close>
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </IconButton>
          </div>

          {/* Free Shipping Bar */}
          <div className="border-b border-border-subtle bg-surface-muted px-6 py-3">
            <div className="flex justify-between text-xs font-medium text-fg-default">
              <span>{t("freeShipping")}</span>
              <span>
                {amountLeftInCents > 0
                  ? `${formatMoney(amountLeftInCents, "USD", locale)} ${t("away")}`
                  : t("unlockedFreeShipping")}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-pill bg-surface-hover">
              <div
                className="h-full rounded-pill bg-status-success transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Items */}
          <div className="flex-1 overflow-y-auto px-6 py-4">
            {items.length === 0 ? (
              // State 3 (drawer variant): the same shared region as `/cart`, so
              // the two surfaces cannot describe an empty basket differently.
              <div className="flex h-full flex-col justify-center py-8">
                <CartEmptyState
                  data-testid="cart-drawer-empty"
                  title={t("empty")}
                  description={t("emptyHint")}
                  continueShoppingLabel={t("continueShopping")}
                  browseCatalogLabel={t("browseCatalog")}
                  homeHref={`/${locale}`}
                  catalogHref={`/${locale}/catalog`}
                  onContinueShopping={closeCartDrawer}
                  className="border-0 bg-transparent px-0"
                />
              </div>
            ) : (
              <ul className="divide-y divide-border-subtle">
                {items.map((item) => (
                  <li key={item.id} className="flex py-4">
                    <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-control border border-border-subtle bg-surface-sunken text-xs font-bold text-fg-muted">
                      {item.title.charAt(0)}
                    </div>
                    <div className="ml-4 flex flex-1 flex-col">
                      <div className="flex justify-between text-sm font-semibold text-fg-default">
                        <h3>{item.title}</h3>
                        <p className="ml-4">
                          {formatMoney(
                            (item.unitPriceInCents + (item.optionsDeltaInCents ?? 0)) * item.quantity,
                            "USD",
                            locale
                          )}
                        </p>
                      </div>
                      <p className="mt-0.5 text-xs text-fg-muted">{item.variantName}</p>
                      {/* Purchase-time customizations (ISS-115), display-only */}
                      {(item.optionSummaries ?? []).length > 0 && (
                        <div className="mt-1 space-y-0.5">
                          {(item.optionSummaries ?? []).map((option) => (
                            <p
                              key={`${item.id}-${option.name}`}
                              className="text-xs text-fg-muted"
                            >
                              {option.name}: {option.label}
                              {option.priceDeltaInCents > 0 && (
                                <span className="ml-1 font-semibold text-status-success">
                                  +{formatMoney(option.priceDeltaInCents, "USD", locale)}
                                </span>
                              )}
                            </p>
                          ))}
                        </div>
                      )}
                      <div className="mt-2 flex items-center justify-between text-xs">
                        <div className="flex items-center rounded border border-border-subtle">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={t("decreaseQuantity")}
                            onClick={() => updateItem(item.id, item.quantity - 1)}
                            className="h-6 px-2 py-0.5"
                          >
                            −
                          </Button>
                          <span className="px-2 py-0.5 font-medium text-fg-default" aria-live="polite">{item.quantity}</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={t("increaseQuantity")}
                            onClick={() => updateItem(item.id, item.quantity + 1)}
                            className="h-6 px-2 py-0.5"
                          >
                            +
                          </Button>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          className="font-medium text-status-error hover:text-status-error"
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
          <div className="border-t border-border-subtle px-6 py-4 bg-surface-muted">
            <div className="flex justify-between text-base font-bold text-fg-default">
              <p>{t("subtotal")}</p>
              <p>{formatMoney(subtotalInCents, "USD", locale)}</p>
            </div>
            <p className="mt-1 text-xs text-fg-muted">{t("shippingTaxes")}</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Button asChild variant="outline" className="w-full">
                <Link href={`/${locale}/cart`} onClick={closeCartDrawer}>
                  {t("viewFullCart")}
                </Link>
              </Button>
              <Button asChild variant="primary" className="w-full">
                <Link href={`/${locale}/checkout`} onClick={closeCartDrawer}>
                  {t("checkout")}
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
