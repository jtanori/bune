import React, { type ReactNode } from "react";
import type { PdpSlotProps } from "@/themes/slot-contracts";

export interface PdpMediaGalleryProps {
  title: string;
  availableStock: number;
  inStockLabel: string;
  outOfStockLabel: string;
  mediaLabel: string;
  children?: ReactNode;
}

export function PdpMediaGallery({
  title,
  availableStock,
  inStockLabel,
  outOfStockLabel,
  mediaLabel,
  children,
}: PdpMediaGalleryProps) {
  return (
    <section className="lg:col-span-7" aria-label={mediaLabel}>
      <div className="relative flex aspect-4/3 w-full items-center justify-center overflow-hidden rounded-card border border-border-subtle bg-surface-muted text-6xl font-bold text-fg-subtle">
        {children ?? title.charAt(0)}
        <div className="absolute start-4 top-4">
          {availableStock > 0 ? (
            <span className="rounded-pill bg-status-success px-3 py-1 text-xs font-semibold text-fg-on-status shadow-xs">
              {inStockLabel}
            </span>
          ) : (
            <span className="rounded-pill bg-status-error px-3 py-1 text-xs font-semibold text-fg-on-status shadow-xs">
              {outOfStockLabel}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

/** Server fallback used by the typed PdpMediaGallery storefront slot. */
export function PdpMediaGalleryFallback({ product }: PdpSlotProps) {
  return <>{product.title.charAt(0)}</>;
}
