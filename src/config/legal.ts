import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { readLegalBundle } from "@/modules/compliance/repository";
import { getCurrentLegalVersions } from "@/modules/compliance/versions";
import { interpolateLegalIdentity } from "@/modules/compliance/interpolate";

// Arguments (locale) are part of the cache key. A short TTL also bounds a
// temporarily unavailable database's draft fallback. Owner writes in ISS-126
// must invalidate the shared `legal` tag, including identity and consent IDs.
export const getLegalBundle = cache(
  unstable_cache((locale: string) => readLegalBundle(locale), ["legal-bundle-v2-integrity"], {
    tags: ["legal"],
    revalidate: 60,
  }),
);

export async function getLegalIdentity(locale: string = "en") {
  const bundle = await getLegalBundle(locale);
  return interpolateLegalIdentity(bundle.identity, bundle.locale);
}

export async function getLegalVersions(locale: string) {
  return getCurrentLegalVersions(await getLegalBundle(locale));
}
