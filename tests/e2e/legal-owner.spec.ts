import { randomBytes, randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { test, expect } from "../helpers/legal-app";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { and, eq } from "drizzle-orm";
import * as schema from "../../src/infrastructure/db/schema";
import { seedLegalDefaults } from "../../src/modules/compliance/seed";
import { legalIdentityFixture } from "../helpers/legal-fixtures";

let db: PostgresJsDatabase<typeof schema>;
let appUrl: string;
const tokens: Record<string, string> = {};
let mxPrivacyId: string;
const title = `Reviewed browser policy ${randomUUID()}`;
const newDraft = `Unpublished browser edit ${randomUUID()}`;

async function session(page: Page, role: string) {
  await page.context().clearCookies();
  await page
    .context()
    .addCookies([{ name: "commerce_session_user", value: tokens[role]!, url: appUrl }]);
}
async function submit(page: Page, testId: string) {
  await Promise.all([
    page.waitForResponse(
      (response) => response.request().method() === "POST" && response.status() < 400,
    ),
    page.getByTestId(testId).locator('button[type="submit"]').click(),
  ]);
}

test.beforeAll(async ({ legalApp }) => {
  db = legalApp.database;
  appUrl = legalApp.url;
  await seedLegalDefaults(db, ["mx"]);
  const [document] = await db
    .select()
    .from(schema.legalDocuments)
    .where(
      and(
        eq(schema.legalDocuments.pack, "mx"),
        eq(schema.legalDocuments.documentKey, "privacy"),
        eq(schema.legalDocuments.locale, "en"),
      ),
    );
  mxPrivacyId = document!.id;
  for (const role of ["owner", "admin", "customer", "collaborator"]) {
    const [user] = await db
      .insert(schema.users)
      .values({ role, email: `legal-browser-${role}-${randomUUID()}@merchant.test` })
      .returning();
    tokens[role] = randomBytes(32).toString("hex");
    await db
      .insert(schema.sessions)
      .values({ userId: user!.id, token: tokens[role]!, expiresAt: new Date(Date.now() + 600000) });
  }
});

test("owner reviews, edits, withdraws and restores without silently republishing; shared legal DB stays untouched", async ({
  page,
}) => {
  await session(page, "owner");
  await page.goto("/en/admin/settings/legal");
  await expect(page.getByTestId("nav-legal")).toBeVisible();
  await expect(page.getByTestId("nav-compliance")).toBeVisible();
  for (const [field, value] of Object.entries(legalIdentityFixture))
    await page.getByTestId("legal-identity-form").locator(`[name="${field}"]`).fill(value);
  await submit(page, "legal-identity-form");
  await expect
    .poll(async () => (await db.select().from(schema.legalSettings))[0]?.legalName)
    .toBe(legalIdentityFixture.legalName);
  await page.goto("/en/admin/settings/legal?tab=jurisdiction");
  await page.locator('input[name="mx"]').check();
  await page.locator('select[name="complianceMode"]').selectOption("live");
  await submit(page, "legal-jurisdiction-form");
  await page.goto(`/en/admin/settings/legal?tab=documents&document=${mxPrivacyId}`);
  const form = page.getByTestId("legal-draft-form");
  await form.locator('input[name="title"]').fill(title);
  await form
    .locator('textarea[name="summary"]')
    .fill("Browser fixture policy; not production legal advice.");
  while ((await page.getByTestId("legal-section-editor").count()) > 1) {
    await page
      .getByTestId("legal-section-editor")
      .last()
      .getByRole("button", { name: "Remove section" })
      .click();
  }
  const section = page.getByTestId("legal-section-editor").first();
  await section.getByLabel("Section ID").fill("contact");
  await section.getByLabel("Title", { exact: true }).fill("Merchant contact");
  await section
    .getByLabel("Body", { exact: true })
    .fill("Contact {{legalName}} at {{address}} or {{contactEmail}}.");
  await page.getByTestId("legal-draft-preview").locator("summary").click();
  await expect(page.getByTestId("legal-draft-preview")).toContainText(
    legalIdentityFixture.legalName,
  );
  await submit(page, "legal-draft-form");
  await expect
    .poll(
      async () =>
        (
          await db
            .select()
            .from(schema.legalDocuments)
            .where(eq(schema.legalDocuments.id, mxPrivacyId))
        )[0]?.status,
    )
    .toBe("draft");
  const publicPage = await page.context().newPage();
  try {
    await publicPage.goto("/en/privacy");
    await expect(publicPage.getByRole("heading", { level: 1 })).not.toHaveText(title);
    await page.reload();
    await page.locator('input[name="reviewed"]').check();
    await submit(page, "legal-publish-form");
    await publicPage.reload();
    await expect(publicPage.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(publicPage.getByTestId("legal-draft-banner")).toHaveCount(0);
    await expect(publicPage.getByTestId("mx-statutory-identity")).toContainText(
      legalIdentityFixture.taxId,
    );
    await expect(publicPage.getByTestId("mx-statutory-identity")).toContainText("PROFECO");
    await page.reload();
    await expect(page.getByTestId("legal-version-history")).toContainText(title);
    await page.getByTestId("legal-draft-form").locator('input[name="title"]').fill(newDraft);
    await submit(page, "legal-draft-form");
    await publicPage.reload();
    await expect(publicPage.getByRole("heading", { level: 1 })).toHaveText(title);
    await page.reload();
    await page.getByTestId("legal-archive-form").getByRole("checkbox").check();
    await submit(page, "legal-archive-form");
    await expect(page.getByTestId("legal-restore-form")).toBeVisible();
    await expect(page.getByTestId("legal-draft-form")).toHaveCount(0);
    await publicPage.reload();
    await expect(publicPage.getByTestId("legal-draft-banner")).toBeVisible();
    await expect(publicPage.getByRole("heading", { level: 1 })).not.toHaveText(title);
    await submit(page, "legal-restore-form");
    await expect(page.getByTestId("legal-draft-form")).toBeVisible();
    await publicPage.reload();
    // Restoring is not publication: a withdrawn policy must not reappear.
    await expect(publicPage.getByTestId("legal-draft-banner")).toBeVisible();
    await expect(publicPage.getByRole("heading", { level: 1 })).not.toHaveText(newDraft);
    await page.locator('input[name="reviewed"]').check();
    await submit(page, "legal-publish-form");
    await publicPage.reload();
    await expect(publicPage.getByRole("heading", { level: 1 })).toHaveText(newDraft);
    await expect(publicPage.getByTestId("legal-draft-banner")).toHaveCount(0);
    await expect(page.getByTestId("legal-version-history")).toContainText("archived");
    await expect(page.getByTestId("legal-version-history")).toContainText(title);
    await page.goto("/en/admin/compliance");
    await expect(page.getByTestId("legal-release-status")).toContainText("BLOCKED");
    // MX overrides only five keys: readiness links must still select the base
    // shipping/accessibility document, not an unrelated first document.
    for (const key of ["shipping", "accessibility"]) {
      await page.goto("/en/admin/compliance");
      const check = page
        .getByTestId("legal-readiness")
        .locator("li")
        .filter({
          has: page.locator("code").filter({ hasText: `en/legal-${key}-publication` }),
        });
      await check.getByRole("link", { name: "Edit", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: new RegExp(`^base/${key}/en@`) }),
      ).toBeVisible();
    }
  } finally {
    await publicPage.close();
  }
});

for (const role of ["admin", "customer", "collaborator"]) {
  test(`${role} session cannot read either owner page or see owner navigation`, async ({
    page,
  }) => {
    await session(page, role);
    for (const path of ["/en/admin/settings/legal", "/en/admin/compliance"]) {
      const response = await page.goto(path);
      expect(response?.status() === 404 || /\/login/.test(page.url())).toBe(true);
      await expect(page.getByTestId("legal-editor")).toHaveCount(0);
      await expect(page.getByTestId("legal-readiness")).toHaveCount(0);
      await expect(page.getByTestId("nav-legal")).toHaveCount(0);
      await expect(page.getByTestId("nav-compliance")).toHaveCount(0);
    }
  });
}
