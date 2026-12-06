import { expect, type Page } from "@playwright/test";

/**
 * `load` does not mean React has committed every streamed Suspense segment.
 * React stages these in hidden S:* containers and can defer their removal
 * until after hydration has mounted the live tree. Wait for that hand-off,
 * rather than ignoring hidden elements or weakening strict page assertions.
 *
 * This selector intentionally tracks React's streaming transport, not product
 * markup. A stuck segment times out; duplicate headings/scripts in the final
 * tree are still checked separately (including hidden elements).
 */
export async function waitForStreamedContent(page: Page): Promise<void> {
  await page.waitForLoadState("load");
  await expect(page.locator('div[hidden][id^="S:"]')).toHaveCount(0);
}
