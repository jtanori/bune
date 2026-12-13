import { defineConfig, devices } from "@playwright/test";

const e2eDatabaseUrl =
  process.env.E2E_DATABASE_URL ?? "postgres://commerce:commerce@localhost:5434/commerce_bune_test";
const e2eBaseUrl = process.env.PLAYWRIGHT_TEST_BASE_URL ?? "http://localhost:3100";
const e2ePort = new URL(e2eBaseUrl).port || "3100";

// Test workers read the fixture client from process.env, not webServer.env.
process.env.DATABASE_URL = e2eDatabaseUrl;
process.env.DATABASE_URL_UNPOOLED = e2eDatabaseUrl;

export default defineConfig({
  testDir: "./tests/e2e",
  // Multi-route journeys (institutional pages + checkout) need more than the 30s default.
  timeout: 60_000,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 1,
  workers: process.env.CI ? 1 : 1,
  reporter: [["html", { open: "never" }], ["list"]],
  use: {
    baseURL: e2eBaseUrl,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    // The evidence bundle needs the video of a failure, so this stays on in CI.
    // It is disabled only when the runner has no ffmpeg (a sandbox image), and
    // the env var is read here rather than committed as a different value.
    video: process.env.PLAYWRIGHT_DISABLE_VIDEO === "1" ? "off" : "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `npm run start -- -p ${e2ePort}`,
    env: {
      DATABASE_URL: e2eDatabaseUrl,
      DATABASE_URL_UNPOOLED: e2eDatabaseUrl,
    },
    url: `${e2eBaseUrl}/api/health`,
    reuseExistingServer: false,
    timeout: 120000,
  },
});
