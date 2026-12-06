/** Server-provided variant and purchase-time customization presentation data. */
export interface PdpVariant {
  id: string;
  name: string;
  sku: string;
  priceInCents: number;
  /** Display-only "was" price; never feeds the cart or payment providers. */
  compareAtPriceInCents?: number | null;
  currency: string;
  availableStock: number;
}

export interface PdpCustomOption {
  id: string;
  name: string;
  type: "select" | "text" | "checkbox";
  required: boolean;
  values: Array<{ id: string; value: string; priceDeltaInCents: number }>;
}
