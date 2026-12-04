#!/usr/bin/env npx tsx
/**
 * Contract-window precondition: MAINTENANCE_MODE must be active and verified
 * before a contract migration (ISS-128 §I.2). Storefront 503; readiness/admin
 * reachable.
 */
function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  const baseUrl = (
    argValue("--base-url") ??
    process.env.APP_URL ??
    process.env.PROD_APP_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    ""
  ).replace(/\/+$/, "");

  if (!baseUrl) {
    console.error("[release:maintenance] a base URL is required");
    process.exit(1);
  }

  const fetchWithTimeout = (pathname: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}${pathname}`, { ...init, signal: AbortSignal.timeout(15_000) });

  const storefront = await fetchWithTimeout("/en", { redirect: "manual" });
  const ready = await fetchWithTimeout("/api/ready");
  const admin = await fetchWithTimeout("/en/admin", { redirect: "manual" });

  const ok = storefront.status === 503 && ready.status === 200 && !(admin.status === 503);

  console.log(
    `[release:maintenance] storefront=${storefront.status} ready=${ready.status} admin=${admin.status}`,
  );

  if (!ok) {
    console.error(
      "[release:maintenance] maintenance mode is not active/verified; enable MAINTENANCE_MODE and redeploy",
    );
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("[release:maintenance] error:", error instanceof Error ? error.message : error);
  process.exit(1);
});
