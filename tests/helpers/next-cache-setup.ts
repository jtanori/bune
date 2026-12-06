import { vi } from "vitest";

/**
 * Global `next/cache` double for the test suite (ISS-182).
 *
 * `unstable_cache` requires a Next request/render store. Under this repo's
 * `isolate: false`, every integration file runs in one process, so whichever
 * file registers the real implementation first also decides what the settings
 * layer caches for all the others — a suite that seeds the configuration could
 * be answered from another suite's cached read. Registering one deterministic
 * double for every file removes the ordering dependency at the root instead of
 * patching it per suite.
 *
 * Files that need different behaviour still override it with their own
 * `vi.mock("next/cache", …)`.
 */
vi.mock("next/cache", async () => (await import("./settings-cache-mock")).nextCacheMock);
