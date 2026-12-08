import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { test, expect } from "../helpers/legal-app";
import { users, sessions, products, orders } from "../../src/infrastructure/db/schema";
import { waitForStreamedContent } from "./helpers/streaming";

// Reuse the existing guarded, disposable database + isolated production app.
// The reversible failure below must NEVER be applied to the shared E2E DB.
test.beforeEach(async ({ page, legalApp }) => {
  const [admin] = await legalApp.database
    .insert(users)
    .values({ email: `admin-${randomUUID()}@example.test`, role: "admin" })
    .returning();
  const token = randomBytes(32).toString("hex");
  await legalApp.database
    .insert(sessions)
    .values({ userId: admin!.id, token, expiresAt: new Date(Date.now() + 600000) });
  await page
    .context()
    .addCookies([{ name: "commerce_session_user", value: token, url: legalApp.url }]);
});

test("missing admin detail records retain HTTP 404 before any fallback streams", async ({
  page,
}) => {
  for (const path of [
    `/en/admin/customers/${randomUUID()}`,
    `/en/admin/orders/absent-${randomUUID()}`,
    `/en/admin/products/${randomUUID()}/edit`,
  ]) {
    const response = await page.goto(path);
    await waitForStreamedContent(page);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found", exact: true })).toBeVisible();
  }
});

test("existing detail records still render after the pre-stream lookup", async ({
  page,
  legalApp,
}) => {
  const [customer] = await legalApp.database
    .insert(users)
    .values({ email: `customer-${randomUUID()}@example.test` })
    .returning();
  const [product] = await legalApp.database
    .insert(products)
    .values({ title: "Recovery fixture", slug: `recovery-${randomUUID()}` })
    .returning();
  const [order] = await legalApp.database
    .insert(orders)
    .values({
      orderNumber: `recovery-${randomUUID()}`,
      currency: "USD",
      subtotalInCents: 100,
      totalInCents: 100,
    })
    .returning();
  for (const path of [
    `/en/admin/customers/${customer!.id}`,
    `/en/admin/orders/${order!.orderNumber}`,
    `/en/admin/products/${product!.id}/edit`,
  ]) {
    const response = await page.goto(path);
    await waitForStreamedContent(page);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Page not found", exact: true })).toHaveCount(0);
    await expect(page.locator('[data-state="error"]')).toHaveCount(0);
    await expect(page.locator("h1")).toHaveCount(1);
  }
});

test("retry re-runs the real server query and recovers after the database fault clears", async ({
  page,
  legalApp,
}) => {
  await legalApp.database
    .insert(products)
    .values({ title: "Recovered product", slug: `recovered-${randomUUID()}` });
  let unavailable = false;
  try {
    // Guarded fixture owns this migrated database and drops it at teardown.
    await legalApp.database.execute(sql`alter table products rename to ac02_unavailable_products`);
    unavailable = true;
    await page.goto("/en/admin/products");
    const error = page.locator('[data-slot="admin-state"][data-state="error"]');
    await expect(error).toBeVisible();
    await expect(error.getByRole("alert")).toBeVisible();
    await expect(error).not.toContainText("ac02_unavailable_products");
    await expect(page.locator('[data-state="empty"]')).toHaveCount(0);
    await legalApp.database.execute(sql`alter table ac02_unavailable_products rename to products`);
    unavailable = false;
    const freshData = page.waitForResponse(
      (response) =>
        response.request().headers().rsc === "1" &&
        new URL(response.url()).pathname === "/en/admin/products",
    );
    await error.getByRole("button", { name: "Try again" }).click();
    expect((await freshData).ok()).toBe(true);
    await waitForStreamedContent(page);
    await expect(error).toHaveCount(0);
    await expect(page.getByRole("cell", { name: "Recovered product", exact: false })).toBeVisible();
  } finally {
    if (unavailable)
      await legalApp.database.execute(
        sql`alter table ac02_unavailable_products rename to products`,
      );
  }
});

test("capability denials are HTTP redirects before list loading can stream", async ({
  page,
  legalApp,
}) => {
  const [collaborator] = await legalApp.database
    .insert(users)
    .values({
      email: `collaborator-${randomUUID()}@example.test`,
      role: "collaborator",
    })
    .returning();
  const token = randomBytes(32).toString("hex");
  await legalApp.database.insert(sessions).values({
    userId: collaborator!.id,
    token,
    expiresAt: new Date(Date.now() + 600000),
  });
  await page
    .context()
    .addCookies([{ name: "commerce_session_user", value: token, url: legalApp.url }]);
  for (const route of [
    "users",
    "jobs",
    "llm-costs",
    "products",
    "orders",
    "customers",
    "inventory",
    "newsletter",
    "deliverables",
    "sessions",
    "contact",
  ]) {
    const response = await page.request.get(`/en/admin/${route}`, { maxRedirects: 0 });
    expect(response.status(), route).toBe(307);
    expect(new URL(response.headers().location!, legalApp.url).pathname).toBe(
      route === "inventory" ? "/en/login" : "/en/admin",
    );
    expect(await response.text()).not.toContain('data-slot="admin-data-table"');
  }
});
