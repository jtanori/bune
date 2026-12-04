import { test, expect } from "@playwright/test";
import { db } from "../../src/infrastructure/db/client";
import { orders, orderItems } from "../../src/infrastructure/db/schema";
import { eq } from "drizzle-orm";

/**
 * ISS-117 DASH-P1-AC-02 (E2E): admin finds an order, views the immutable
 * snapshot detail (line items + options_snapshot), and fulfills/cancels it
 * through the UI.
 *
 * Neither seeder creates orders, so this spec plants a fixture order directly
 * via the DB client (pure node — drizzle + postgres-js, no Next imports) and
 * removes it afterwards. DATABASE_URL is provided by the CI workflow env.
 */
const orderNumber = `E2E-ORD-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
let orderId: string;

test.beforeAll(async () => {
  const [order] = await db
    .insert(orders)
    .values({
      orderNumber,
      status: "paid",
      subtotalInCents: 4500,
      taxInCents: 0,
      shippingInCents: 0,
      totalInCents: 4500,
      currency: "USD",
    })
    .returning({ id: orders.id });
  orderId = order!.id;

  await db.insert(orderItems).values({
    orderId,
    productTitle: "E2E Fixture Hoodie",
    variantName: "M",
    sku: `SKU-E2E-${Date.now()}`,
    unitPriceInCents: 4500,
    quantity: 1,
    totalPriceInCents: 4500,
    optionsSnapshot: [
      {
        optionId: "00000000-0000-0000-0000-0000000000b1",
        optionName: "Gift wrap",
        valueType: "select",
        valueLabel: "Premium box",
        priceDeltaInCents: 500,
      },
    ],
  });
});

test.afterAll(async () => {
  if (orderId) {
    await db.delete(orders).where(eq(orders.id, orderId));
  }
  // Close the pool so the Playwright worker can exit cleanly.
  const { sql } = await import("../../src/infrastructure/db/client");
  await sql.end({ timeout: 0 });
});

test.describe("Admin order detail E2E", () => {
  test("finds, views, fulfills, and cancels an order", async ({ page }) => {
    // 1. Log in as admin
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', "admin@example.com");
    await page.fill('input[name="password"]', "AdminPassword123!");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/en\/admin/, { timeout: 15000 });

    // 2. Find the fixture order via the list search
    await page.goto(`/en/admin/orders?q=${orderNumber}`, { waitUntil: "domcontentloaded" });
    const detailLink = page.locator('[data-testid="order-detail-link"]');
    await expect(detailLink).toBeVisible();
    await detailLink.click();
    await page.waitForURL(new RegExp(`/en/admin/orders/${orderNumber}`));

    // 3. The immutable snapshot renders
    await expect(page.locator('[data-testid="admin-order-detail"]')).toBeVisible();
    await expect(page.getByText("E2E Fixture Hoodie")).toBeVisible();
    await expect(page.locator('[data-testid="options-snapshot"]')).toContainText("Gift wrap");
    await expect(page.locator('[data-testid="options-snapshot"]')).toContainText("Premium box");
    await expect(page.locator('[data-testid="order-total"]')).toBeVisible();

    // 4. Fulfill through the UI
    await expect(page.locator('[data-testid="order-status-badge"]')).toHaveText("paid");
    await page.locator('[data-testid="mark-fulfilled"]').click();
    await expect(page.locator('[data-testid="order-status-badge"]')).toHaveText("fulfilled", {
      timeout: 15000,
    });

    // 5. Cancel through the UI
    await page.locator('[data-testid="cancel-order"]').click();
    await expect(page.locator('[data-testid="order-status-badge"]')).toHaveText("cancelled", {
      timeout: 15000,
    });
  });
});
