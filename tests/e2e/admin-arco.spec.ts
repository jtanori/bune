import { test, expect } from "@playwright/test";
import { inArray, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import {
  adminAuditLog,
  orderAddresses,
  orders,
  privacyRequests,
} from "../../src/infrastructure/db/schema";
import { SEEDED_ADMIN_EMAIL, SEEDED_ADMIN_PASSWORD } from "./helpers/accounts";

/**
 * ISS-163 (AC-3): staff record a rectification request, apply a contact
 * correction to an open order, and see the recorded correction and approved
 * response templates. The order is planted through a spec-owned DB client,
 * like `admin-order-detail.spec.ts`, because neither seeder creates orders.
 * The client is closed here; later specs keep their own connections.
 */
const client = postgres(process.env.DATABASE_URL!, { max: 1 });
const db = drizzle(client);

const suffix = randomUUID().slice(0, 8);
const orderNumber = `E2E-RECT-${Date.now()}-${suffix}`;
const subjectEmail = `e2e-rect-${suffix}@example.test`;
const correctedEmail = `e2e-rect-new-${suffix}@example.test`;
let orderId: string;
let requestIds: string[] = [];

test.beforeAll(async () => {
  const [order] = await db
    .insert(orders)
    .values({
      orderNumber,
      guestEmail: subjectEmail,
      status: "paid",
      subtotalInCents: 2500,
      totalInCents: 2500,
      currency: "USD",
    })
    .returning({ id: orders.id });
  orderId = order!.id;

  await db.insert(orderAddresses).values({
    orderId,
    type: "shipping",
    fullName: "Old Buyer",
    line1: "1 Old Street",
    city: "Old City",
    state: "CA",
    postalCode: "90000",
    country: "US",
  });
});

test.afterAll(async () => {
  const rows = await db
    .select({ id: privacyRequests.id })
    .from(privacyRequests)
    .where(eq(privacyRequests.subjectEmail, subjectEmail));
  requestIds = rows.map((row) => row.id);

  const entityIds = [orderId, ...requestIds];
  await db.delete(adminAuditLog).where(inArray(adminAuditLog.entityId, entityIds));
  await db.delete(privacyRequests).where(eq(privacyRequests.subjectEmail, subjectEmail));
  await db.delete(orderAddresses).where(eq(orderAddresses.orderId, orderId));
  await db.delete(orders).where(eq(orders.id, orderId));
  await client.end({ timeout: 0 });
});

test("records a rectification request and corrects an open order", async ({ page }) => {
  await page.goto("/en/login", { waitUntil: "domcontentloaded" });
  await page.fill('input[name="email"]', SEEDED_ADMIN_EMAIL);
  await page.fill('input[name="password"]', SEEDED_ADMIN_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/en\/admin/, { timeout: 15000 });

  await page.goto("/en/admin/arco", { waitUntil: "domcontentloaded" });
  const createForm = page.locator('form:has(input[name="subjectEmail"])');
  await createForm.locator('select[name="type"]').selectOption("rectification");
  await createForm.locator('input[name="subjectEmail"]').fill(subjectEmail);
  await createForm
    .locator('textarea[name="details"]')
    .fill("Please correct the contact details on my order.");
  await createForm.locator('button[type="submit"]').click();
  await page.waitForURL(/updated=created/, { timeout: 10000 });

  const row = page
    .locator('[data-testid^="privacy-row-"]')
    .filter({ hasText: subjectEmail })
    .first();
  await expect(row).toBeVisible();
  await row.locator('[data-testid^="privacy-rectify-"]').click();
  await page.waitForURL(/\/admin\/arco\/[^/]+\/rectify/, { timeout: 10000 });

  const orderForm = page.getByTestId("rectify-order-form");
  await expect(orderForm).toBeVisible();
  await orderForm.locator('input[name="orderNumber"]').fill(orderNumber);
  await orderForm.locator('input[name="guestEmail"]').fill(correctedEmail);
  await orderForm.locator('input[name="fullName"]').fill("Corrected Buyer");
  await orderForm.locator('input[name="line1"]').fill("9 New Street");
  await orderForm.locator('input[name="city"]').fill("New City");
  await orderForm.locator('input[name="state"]').fill("TX");
  await orderForm.locator('input[name="postalCode"]').fill("73301");
  await orderForm.locator('input[name="country"]').fill("US");
  await orderForm.locator('button[type="submit"]').click();
  await page.waitForURL(/updated=rectified/, { timeout: 10000 });

  await expect(page.locator('[data-testid^="privacy-rectification-"]').first()).toContainText(
    "guest_email",
  );

  const [corrected] = await db
    .select({ guestEmail: orders.guestEmail })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);
  expect(corrected?.guestEmail).toBe(correctedEmail);

  await page.getByTestId("privacy-templates-link").click();
  await page.waitForURL(/\/admin\/arco\/templates/, { timeout: 10000 });
  await expect(page.getByTestId("admin-arco-templates")).toBeVisible();
  await expect(page.getByTestId("privacy-template-rectification-resolved")).toBeVisible();
});
