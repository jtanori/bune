/**
 * Deterministic stand-in for `next/cache` in integration tests (ISS-182).
 *
 * Why this exists instead of a bare passthrough
 * ---------------------------------------------
 * `unstable_cache` needs a Next request/render store, so every suite mocks it.
 * The obvious mock is a passthrough that simply calls the function — no caching
 * at all. That is *not* what production does, and under this repo's
 * `isolate: false` (one process for the whole integration run) it produced a
 * genuinely maddening failure mode:
 *
 *   - The settings service installs `unstable_cache(...)` at module load, so the
 *     registration that wins is the one from the suite that imported the module
 *     first. Later suites' mocks could not take effect.
 *   - A passthrough never invalidates, so a suite that cleared the configuration
 *     row could still read a previously cached answer.
 *   - Result: `module_disabled` failures that appeared in roughly half of full
 *     runs, always passed when the suite ran alone, and never pointed at the
 *     suite that actually caused them.
 *
 * This mock keeps a real cache, keyed the way `unstable_cache` keys it and
 * invalidated by tag exactly like production. Seeding through
 * `tests/helpers/settings-fixture.ts` calls `revalidateTag(SETTINGS_CACHE_TAG)`,
 * so the mock behaves like a real write: the next read sees the new value
 * regardless of which suite seeded it or in what order.
 */

type CacheEntry = { value: unknown; tags: string[] };

const STORE_KEY = "__commerce_test_unstable_cache__";

function store(): Map<string, CacheEntry> {
  const globalScope = globalThis as unknown as Record<string, Map<string, CacheEntry> | undefined>;
  return (globalScope[STORE_KEY] ??= new Map<string, CacheEntry>());
}

/** Drop everything — for suites that assert from a clean slate. */
export function resetUnstableCacheStore(): void {
  store().clear();
}

export function unstableCache<
  T extends (...args: never[]) => Promise<unknown>,
>(fn: T, keys: string[] = [], options?: { tags?: string[] }): T {
  const id = keys.join("|");

  return (async (...args: never[]) => {
    const cache = store();
    const hit = cache.get(id);
    if (hit) return hit.value;

    const value = await fn(...args);
    cache.set(id, { value, tags: options?.tags ?? [] });
    return value;
  }) as unknown as T;
}

export function revalidateTag(tag: string): void {
  const cache = store();
  for (const [id, entry] of cache) {
    if (entry.tags.includes(tag)) cache.delete(id);
  }
}

export function revalidatePath(): void {
  /* nothing to do in a non-rendering environment */
}

/** The object each suite's `vi.mock("next/cache", …)` should return. */
export const nextCacheMock = {
  unstable_cache: unstableCache,
  revalidateTag,
  revalidatePath,
};
