/**
 * Store policy — server-authoritative values that affect money, availability,
 * or customer promises. This is not a theme token and must never be writable by
 * a client request.
 */
export interface StorePolicy {
  /** Display-only preference for a mixed catalog. Never used for charges or conversion. */
  featuredCurrency: string;
  shipping: {
    /** Subtotal at or above which standard shipping is free. */
    freeThresholdInCents: number;
    /** Flat standard shipping charged below the threshold. */
    standardInCents: number;
  };
  returns: {
    windowDays: number;
  };
  inventory: {
    lowStockThreshold: number;
  };
  payments: {
    supportedBadges: string[];
  };
}

export const storePolicy: StorePolicy = {
  featuredCurrency: "MXN",
  shipping: {
    freeThresholdInCents: 10_000,
    standardInCents: 500,
  },
  returns: {
    windowDays: 30,
  },
  inventory: {
    lowStockThreshold: 5,
  },
  payments: {
    supportedBadges: ["Visa", "Mastercard", "Stripe", "Conekta", "OXXO"],
  },
};

/** The one shipping calculation used by checkout and order totals. */
export function shippingForSubtotal(subtotalInCents: number): number {
  const subtotal = Number.isFinite(subtotalInCents) ? Math.max(0, Math.trunc(subtotalInCents)) : 0;
  if (subtotal >= storePolicy.shipping.freeThresholdInCents) return 0;
  return storePolicy.shipping.standardInCents;
}

/** Display-only progress used by the cart drawer. */
export function freeShippingProgress(subtotalInCents: number): {
  thresholdInCents: number;
  amountLeftInCents: number;
  percent: number;
} {
  const threshold = storePolicy.shipping.freeThresholdInCents;
  if (threshold <= 0) {
    return { thresholdInCents: 0, amountLeftInCents: 0, percent: 100 };
  }
  const subtotal = Number.isFinite(subtotalInCents) ? Math.max(0, subtotalInCents) : 0;
  return {
    thresholdInCents: threshold,
    amountLeftInCents: Math.max(threshold - subtotal, 0),
    percent: Math.min((subtotal / threshold) * 100, 100),
  };
}
