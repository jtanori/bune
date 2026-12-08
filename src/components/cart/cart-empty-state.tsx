import * as React from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import Link from "next/link";

/**
 * CartEmptyState — the "empty cart" state (state 3), shared by `/cart` and the
 * cart drawer so the two cannot drift.
 *
 * Contract: DESIGN-SYSTEM-SPEC.md §5.3 (Cart surface: `lines`, `summary`,
 * `empty`, `checkout-cta` — the `empty` region replaces the lines *and* the
 * summary; an empty cart must never render a $0.00 total with a live
 * "Proceed to checkout" button) and §5.4 (`empty` = explanation + primary
 * action).
 *
 * Two actions on purpose: "keep shopping" is what most people want, and
 * "browse the catalog" is the specific next step for someone who arrived from a
 * shared link with nothing in the basket.
 *
 * Copy is passed in by the route (§4.8) — this module does no i18n lookup.
 */
export interface CartEmptyStateProps {
  title: string;
  description: string;
  continueShoppingLabel: string;
  browseCatalogLabel: string;
  /** Locale-prefixed home path; the caller resolves it. */
  homeHref: string;
  /** Locale-prefixed catalog path; the caller resolves it. */
  catalogHref: string;
  /** Drawer use: close the drawer before navigating. */
  onContinueShopping?: () => void;
  className?: string;
  "data-testid"?: string;
}

function CartGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      className="h-8 w-8"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M3 4h2l2.4 10.2a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 2-1.6L21 7H6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="20" r="1.2" />
      <circle cx="18" cy="20" r="1.2" />
    </svg>
  );
}

export function CartEmptyState({
  title,
  description,
  continueShoppingLabel,
  browseCatalogLabel,
  homeHref,
  catalogHref,
  onContinueShopping,
  className,
  "data-testid": testId = "cart-empty",
}: CartEmptyStateProps) {
  return (
    <EmptyState
      data-testid={testId}
      icon={<CartGlyph />}
      title={title}
      description={description}
      className={className}
      action={
        <Button asChild variant="primary">
          <Link href={homeHref} onClick={onContinueShopping}>
            {continueShoppingLabel}
          </Link>
        </Button>
      }
      secondaryAction={
        <Button asChild variant="outline">
          <Link href={catalogHref} onClick={onContinueShopping}>
            {browseCatalogLabel}
          </Link>
        </Button>
      }
    />
  );
}
