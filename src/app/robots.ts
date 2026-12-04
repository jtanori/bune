import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { absoluteUrl } from "@/modules/seo/site-url";

/**
 * Runtime robots.txt (ISS-114, SEO-AC-04).
 *
 * Sensitive routes (admin, api, checkout, login, account, orders) are
 * locale-prefixed (`/en/admin`, …) except the API (`/api`), so each disallow
 * is expanded across every routed locale plus an unprefixed fallback.
 */
export default function robots(): MetadataRoute.Robots {
  const localePrefixes = routing.locales.map((locale) => `/${locale}`);

  const sensitiveRoutes = [
    "/admin",
    "/api",
    "/checkout",
    "/login",
    "/account",
    "/orders",
    "/cart",
    "/register",
  ];

  // Disallow both the exact prefix and anything below it for every locale.
  const disallow = sensitiveRoutes.flatMap((route) =>
    [...localePrefixes, ""].map((prefix) => `${prefix}${route}`),
  );

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow,
    },
    sitemap: absoluteUrl("/sitemap.xml"),
    host: absoluteUrl(""),
  };
}
