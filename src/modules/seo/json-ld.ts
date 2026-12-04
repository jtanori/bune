/**
 * Pure JSON-LD (schema.org) builders for SEO structured data (ISS-114).
 *
 * No DB or Next.js imports — every function is deterministic and unit-testable.
 * Callers (PDP / catalog pages) query their own data and pass plain objects in.
 *
 * Pricing rule (ISS-113): Offer `price` is derived ONLY from `priceInCents`.
 * `compareAtPriceInCents` is a display-only "was" price and is never emitted as
 * an Offer price (SEO-AC-02).
 */

const SCHEMA = "https://schema.org";

export interface OfferInput {
  /** Base variant price in minor units (cents). Sale price is display-only. */
  priceInCents: number;
  /** ISO 4217 code, e.g. "USD" / "MXN". */
  currency: string;
  /** Available stock for this variant; drives schema.org availability. */
  availableStock: number;
}

export interface ProductJsonLdInput {
  title: string;
  description?: string | null;
  /** Absolute or root-relative image URLs. */
  images?: string[];
  offers: OfferInput[];
  /** Canonical product URL (absolute recommended). */
  url?: string;
  sku?: string;
}

export interface JsonLdListItem {
  name: string;
  url: string;
}

type JsonObject = Record<string, unknown>;

/** cents -> major-unit number for schema.org Offer.price (5900 -> 59). */
function toPrice(priceInCents: number): number {
  return Math.round(priceInCents) / 100;
}

function offerNode(offer: OfferInput): JsonObject {
  return {
    "@type": "Offer",
    price: toPrice(offer.priceInCents),
    priceCurrency: offer.currency,
    availability: offer.availableStock > 0 ? `${SCHEMA}/InStock` : `${SCHEMA}/OutOfStock`,
  };
}

function buildProduct(input: ProductJsonLdInput): JsonObject {
  const node: JsonObject = { "@type": "Product", name: input.title };
  if (input.description) node.description = input.description;
  if (input.sku) node.sku = input.sku;
  if (input.images && input.images.length > 0) node.image = input.images;
  if (input.url) node.url = input.url;
  if (input.offers.length > 0) node.offers = input.offers.map(offerNode);
  return node;
}

function buildBreadcrumbList(items: JsonLdListItem[]): JsonObject {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

/** Standalone schema.org Product node (with @context) including its Offers. */
export function productJsonLd(input: ProductJsonLdInput): JsonObject {
  return { "@context": SCHEMA, ...buildProduct(input) };
}

/** Standalone schema.org BreadcrumbList node (with @context). */
export function breadcrumbListJsonLd(items: JsonLdListItem[]): JsonObject {
  return { "@context": SCHEMA, ...buildBreadcrumbList(items) };
}

/** Standalone schema.org ItemList node (with @context) for catalog grids. */
export function itemListJsonLd(items: JsonLdListItem[]): JsonObject {
  return {
    "@context": SCHEMA,
    "@type": "ItemList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: item.url,
    })),
  };
}

/**
 * Combined Product + BreadcrumbList as a single `@graph` document — the
 * production-grade shape for a PDP (one inline script, both rich-result types).
 */
export function productPageJsonLd(input: {
  product: ProductJsonLdInput;
  breadcrumb: JsonLdListItem[];
}): JsonObject {
  const product = buildProduct(input.product);
  const breadcrumb = buildBreadcrumbList(input.breadcrumb);
  return { "@context": SCHEMA, "@graph": [product, breadcrumb] };
}

/**
 * Serialize a JSON-LD document for an inline `<script type="application/ld+json">`
 * tag. Escapes `<` as `\u003c` so a value containing `</script>` can never break
 * out of the tag (XSS hardening for merchant-supplied product text).
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
