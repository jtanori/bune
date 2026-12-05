import { test, expect } from "../helpers/legal-app";

// Dedicated app/database, no warm legal cache: MX was configured before the
// legal settings table became unavailable. Never disturb the shared E2E DB.
test.use({ legalSettingsUnavailable: true });

test("cold-start legal settings failure keeps statutory disclosure visible instead of assuming MX is off", async ({
  page,
}) => {
  await page.goto("/en/privacy");
  await expect(page.getByTestId("legal-draft-banner")).toBeVisible();
  const statutory = page.getByTestId("mx-statutory-identity");
  await expect(statutory).toBeVisible();
  await expect(statutory.getByTestId("legal-identity-unavailable")).toContainText(
    "cannot be verified",
  );
  await expect(statutory).toContainText("Information pending");
  await expect(statutory).not.toContainText("Commerce Starter");
  await page.goto("/es-MX/terms");
  await expect(page.getByTestId("legal-identity-unavailable")).toBeVisible();
  await expect(page.getByTestId("mx-statutory-identity")).toContainText("Información pendiente");
});
