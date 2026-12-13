import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm";
import { z } from "zod";
import { storePolicy } from "@/config/policy";
import { db, type Database, type DrizzleTx } from "@/infrastructure/db/client";
import { products } from "@/infrastructure/db/schema";
import { searchPattern } from "@/lib/pagination";
import { CurrencyCodeSchema, type CurrencyCode } from "@/modules/pricing/types";
import { displayVariantLateral, productCoverLateral } from "./product-display";
import { ProductTypeSchema, type ProductType } from "./types";
import { productImagePublicPath } from "./image-upload";

// Match String.trim() on legacy titles before LIMIT. PostgreSQL's default trim
// only removes ASCII spaces and its regex whitespace class depends on locale.
const TITLE_WHITESPACE =
  "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a" +
  "\u2028\u2029\u202f\u205f\u3000\ufeff";

/** Same display variant, eligibility and stock for the picker, transactional save and storefront. */
function eligibleProducts(database: Database | DrizzleTx, filter?: SQL) {
  const variant = displayVariantLateral(database);
  return database
    .select({
      id: products.id,
      title: products.title,
      slug: products.slug,
      createdAt: products.createdAt,
      priceInCents: variant.priceInCents,
      compareAtPriceInCents: variant.compareAtPriceInCents,
      currency: variant.currency,
      availableStock: variant.availableStock,
    })
    .from(products)
    .innerJoinLateral(variant, sql`true`)
    .where(
      and(
        filter,
        eq(products.isArchived, false),
        eq(variant.isActive, true),
        gt(variant.availableStock, 0),
        gte(variant.priceInCents, 0),
        inArray(variant.currency, CurrencyCodeSchema.options),
        sql`${products.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
        sql`btrim(${products.title}, ${TITLE_WHITESPACE}) <> ''`,
      ),
    )
    .as("eligible");
}

/** A UUID pin is independent of the four offers or the current picker search. */
export async function findHeroChoice(id: string, database: Database | DrizzleTx = db) {
  const eligible = eligibleProducts(database, eq(products.id, id));
  const [choice] = await database
    .select({ id: eligible.id, title: eligible.title, slug: eligible.slug })
    .from(eligible)
    .limit(1);
  return choice;
}

export async function listHeroChoices(query: string, page: number, database: Database = db) {
  const pageSize = 25;
  const pattern = searchPattern(query.slice(0, 255));
  const eligible = eligibleProducts(
    database,
    query ? or(ilike(products.title, pattern), ilike(products.slug, pattern)) : undefined,
  );
  const rows = await database
    .select({ id: eligible.id, title: eligible.title, slug: eligible.slug })
    .from(eligible)
    .orderBy(asc(eligible.title), asc(eligible.id))
    .limit(pageSize + 1)
    .offset((page - 1) * pageSize);
  return { choices: rows.slice(0, pageSize), hasNext: rows.length > pageSize };
}

export interface FeaturedProduct {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  productType?: ProductType;
  priceInCents: number;
  currency: CurrencyCode;
  compareAtPriceInCents: number | null;
  availableStock: number;
  thumbnailUrl: string | null;
  thumbnailAlt: string | null;
}

// Preserve the exact same order when rejoining the bounded window for images.
function offerOrder(
  row: Record<
    "id" | "createdAt" | "priceInCents" | "compareAtPriceInCents" | "currency",
    SQLWrapper
  >,
) {
  return [
    desc(sql`${row.currency} = ${storePolicy.featuredCurrency}`),
    asc(row.currency),
    desc(sql`greatest(0, ${row.compareAtPriceInCents}::bigint - ${row.priceInCents})`),
    desc(row.createdAt),
    desc(row.id),
  ];
}

/**
 * Compare savings only within a currency, never USD cents against MXN centavos.
 * Currency groups sort first so the leading group is always complete up to the
 * limit. A store with only one currency needs no configuration. PostgreSQL's
 * greatest ignores NULL; a missing or non-higher "was" price contributes zero.
 */
async function loadOffers(limit: number, database: Database, pin?: string) {
  const eligible = eligibleProducts(database);
  const top = database
    .select()
    .from(eligible)
    .orderBy(...offerOrder(eligible))
    .limit(limit);
  // UNION after LIMIT keeps an eligible pin in the same statement snapshot
  // without displacing an offer or duplicating a pin already in the grid.
  const ranked = (
    pin ? top.union(database.select().from(eligible).where(eq(eligible.id, pin))) : top
  ).as("ranked");
  // Fetch descriptions and the first upload only for this bounded window, in
  // the same statement. Preserve ordering explicitly across the outer joins.
  const cover = productCoverLateral(database);
  const rows = await database
    .select({
      id: ranked.id,
      title: ranked.title,
      slug: ranked.slug,
      description: products.description,
      productType: products.productType,
      priceInCents: ranked.priceInCents,
      compareAtPriceInCents: ranked.compareAtPriceInCents,
      currency: ranked.currency,
      availableStock: ranked.availableStock,
      imageId: cover.id,
      thumbnailAlt: cover.alt,
    })
    .from(ranked)
    .innerJoin(products, eq(products.id, ranked.id))
    .leftJoinLateral(cover, sql`true`)
    .orderBy(...offerOrder(ranked));
  const offers: FeaturedProduct[] = rows.map(({ imageId, ...row }) => ({
    ...row,
    productType: ProductTypeSchema.safeParse(row.productType).data,
    currency: row.currency as CurrencyCode,
    thumbnailUrl: imageId ? productImagePublicPath(row.id, imageId) : null,
  }));
  const grid = offers.slice(0, limit).filter((row) => row.currency === offers[0]?.currency);
  const selected = pin ? offers.find((row) => row.id === pin) : undefined;
  return { grid, hero: selected ?? grid[0] ?? null };
}

export async function loadFeaturedProducts(limit = 4, database: Database = db) {
  return (await loadOffers(limit, database)).grid;
}

export async function loadHomeProducts(selection: string, database: Database = db) {
  const pin = z.uuid().toLowerCase().safeParse(selection).data;
  return loadOffers(4, database, pin);
}
