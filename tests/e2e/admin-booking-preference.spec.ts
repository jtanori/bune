import { test, expect, type Page } from "@playwright/test";
import postgres from "postgres";
import {
  SEEDED_ADMIN_EMAIL,
  SEEDED_ADMIN_PASSWORD,
  SEEDED_COLLABORATOR_EMAIL,
  SEEDED_COLLABORATOR_PASSWORD,
} from "./helpers/accounts";

const DB_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://commerce:commerce@localhost:5434/commerce_bune_test";

/** Keep the shared E2E database deterministic and isolated per test. */
async function setPreference(email: string, enabled: boolean): Promise<void> {
  const sql = postgres(DB_URL, { max: 1, prepare: false, connect_timeout: 10 });
  try {
    await sql`
      update collaborator_profiles
      set is_accepting_bookings = ${enabled}
      where user_id in (select id from users where email = ${email})
    `;
  } finally {
    await sql.end({ timeout: 2 });
  }
}

async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/en/login", { waitUntil: "domcontentloaded" });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 30000 });
}

/** My Profile is reachable when the preference is off; My Calendar is not. */
async function setPreferenceFromProfile(page: Page, enabled: boolean): Promise<void> {
  await page.goto("/en/admin/my-profile", { waitUntil: "domcontentloaded" });
  const checkbox = page.locator("#is-accepting-bookings");
  await expect(checkbox).toBeVisible();
  if ((await checkbox.isChecked()) !== enabled) {
    await checkbox.click();
  }
  await Promise.all([
    page.waitForResponse(
      (response) => response.request().method() === "POST" && response.status() < 400,
    ),
    page.getByRole("button", { name: "Save Profile" }).click(),
  ]);
}

test.beforeEach(async () => {
  await setPreference(SEEDED_COLLABORATOR_EMAIL, true);
  await setPreference(SEEDED_ADMIN_EMAIL, true);
});

test.afterEach(async () => {
  await setPreference(SEEDED_COLLABORATOR_EMAIL, true);
  await setPreference(SEEDED_ADMIN_EMAIL, true);
});

test.describe("per-user booking preference (ISS-216)", () => {
  test("collaborator off hides My Sessions/My Calendar and the dashboard cards", async ({
    page,
  }) => {
    await login(page, SEEDED_COLLABORATOR_EMAIL, SEEDED_COLLABORATOR_PASSWORD);
    await setPreferenceFromProfile(page, false);

    await page.goto("/en/admin", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("nav-my-sessions")).toHaveCount(0);
    await expect(page.getByTestId("nav-my-calendar")).toHaveCount(0);
    await expect(page.getByTestId("nav-my-orders")).toBeVisible();

    const dashboard = page.getByTestId("collaborator-dashboard");
    await expect(dashboard).toBeVisible();
    await expect(dashboard.getByText("My Sessions")).toHaveCount(0);
    await expect(dashboard.getByText("My Calendar")).toHaveCount(0);
    await expect(dashboard.getByText("My Orders").first()).toBeVisible();

    await page.goto("/en/admin/my-sessions", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/en\/admin$/);
    await page.goto("/en/admin/my-calendar", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/en\/admin$/);

    // My Profile stays reachable and turns it back on.
    await setPreferenceFromProfile(page, true);
    await page.goto("/en/admin", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("nav-my-sessions")).toBeVisible();
    await expect(page.getByTestId("nav-my-calendar")).toBeVisible();
  });

  test("admin off hides only the personal surfaces, not admin Sessions or KPIs", async ({
    page,
  }) => {
    await login(page, SEEDED_ADMIN_EMAIL, SEEDED_ADMIN_PASSWORD);
    await setPreferenceFromProfile(page, false);

    await page.goto("/en/admin", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("nav-my-sessions")).toHaveCount(0);
    await expect(page.getByTestId("nav-my-calendar")).toHaveCount(0);
    await expect(page.getByTestId("nav-sessions")).toBeVisible();
    await expect(page.getByTestId("nav-products")).toBeVisible();
    await expect(page.getByTestId("today-sessions")).toBeVisible();

    await setPreferenceFromProfile(page, true);
    await page.goto("/en/admin", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("nav-my-sessions")).toBeVisible();
    await expect(page.getByTestId("nav-my-calendar")).toBeVisible();
  });
});
