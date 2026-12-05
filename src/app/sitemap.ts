import type { MetadataRoute } from "next";
import { eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { products } from "@/infrastructure/db/schema";
import { routing } from "@/i18n/routing";
import { absoluteUrl } from "@/modules/seo/site-url";

/**
 * Runtime sitemap (ISS-114, SEO-AC-01): one entry per non-archived product PDP
 * for each routed locale, plus the static home + catalog routes. Emits
 * `alternates.languages` so hreflang parity matches the locale-prefixed routing
 * (`localePrefix: "always"`). `lastModified` comes from `products.updated_at`.
 *
 * `force-dynamic` keeps this route out of build-time prerendering so the XML
 * always reflects current DB state (new/renamed products appear without a
 * redeploy; the build never depends on database availability).
 */
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const localeLanguages = (path: string) =>
    Object.fromEntries(routing.locales.map((locale) => [locale, absoluteUrl(`/${locale}${path}`)]));

  const staticEntries: MetadataRoute.Sitemap = [
    "",
    "/catalog",
    "/about",
    "/contact",
    "/faq",
    "/terms",
    "/privacy",
    "/cookies",
    "/shipping",
    "/refunds",
    "/accessibility",
  ].flatMap((path) =>
    routing.locales.map((locale) => ({
      url: absoluteUrl(`/${locale}${path}`),
      alternates: { languages: localeLanguages(path) },
    })),
  );

  const productRows = await db
    .select({ slug: products.slug, updatedAt: products.updatedAt })
    .from(products)
    .where(eq(products.isArchived, false));

  const productEntries: MetadataRoute.Sitemap = productRows.flatMap((product) => {
    const path = `/products/${product.slug}`;
    return routing.locales.map((locale) => ({
      url: absoluteUrl(`/${locale}${path}`),
      lastModified: product.updatedAt,
      alternates: { languages: localeLanguages(path) },
    }));
  });

  return [...staticEntries, ...productEntries];
}
