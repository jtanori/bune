import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  // Component `.tsx` files rely on Next's automatic JSX runtime and do not
  // import React for the classic transform. Vitest's esbuild default is
  // `classic`, so rendering any of them from a unit test would throw
  // "React is not defined". One setting here beats sprinkling `import React`
  // into production components that never needed it.
  esbuild: { jsx: "automatic" },
  test: {
    globals: true,
    environment: "node",
    // next-intl v4 is ESM and imports Next subpaths that need Vite resolution.
    server: { deps: { inline: ["next-intl"] } },
    testTimeout: 20000,
    hookTimeout: 20000,
    fileParallelism: false,
    pool: "forks",
    poolOptions: {
      forks: {
        isolate: false,
      },
    },
    // `next/cache` needs a request store that does not exist here; one
    // deterministic double for every file keeps the settings cache honest under
    // `isolate: false`. See tests/helpers/next-cache-setup.ts.
    setupFiles: ["./tests/helpers/next-cache-setup.ts"],
    // Audit G-T01: coverage floors, ratcheted up as Sprint 0/1 issues land.
    // Run with `npm run test:coverage` (requires @vitest/coverage-v8).
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "lcov"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.d.ts", "src/themes/**", "src/**/types.ts"],
      thresholds: {
        lines: 60,
        functions: 60,
        branches: 50,
        statements: 60,
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      /** See tests/helpers/server-only-marker.ts. */
      "server-only": path.resolve(__dirname, "./tests/helpers/server-only-marker.ts"),
    },
  },
});
