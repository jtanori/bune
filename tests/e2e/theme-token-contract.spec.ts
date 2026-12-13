import { test, expect, type Page } from "@playwright/test";

const pinned = !process.env.THEME_PACKS?.trim() || process.env.THEME_PACKS === "bune-retail";
const defaultPreset = pinned ? "bune-retail" : "minimal-mono";
const THEME_COOKIE = "commerce_theme";
const MODE_COOKIE = "commerce_theme_mode";
const DENSITY_COOKIE = "commerce_theme_density";

async function setThemeCookies(page: Page, theme: string, mode: string, density = "comfortable") {
  await page.context().addCookies([
    { name: THEME_COOKIE, value: theme, url: "http://localhost:3000" },
    { name: MODE_COOKIE, value: mode, url: "http://localhost:3000" },
    { name: DENSITY_COOKIE, value: density, url: "http://localhost:3000" },
  ]);
}

async function readTokenStyles(page: Page) {
  return page.evaluate(() => {
    const fixture = document.createElement("section");
    fixture.id = "theme-token-contract-fixture";
    fixture.innerHTML = `
      <button id="theme-fixture-button" class="bg-brand-primary text-brand-primary-fg">Action</button>
      <input id="theme-fixture-input" class="border border-border-default bg-surface-card text-fg-default" style="height: var(--control-height-md)" />
      <article id="theme-fixture-card" class="border border-border-default bg-surface-card text-fg-default">Card</article>
    `;
    document.body.append(fixture);

    const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
    return {
      theme: document.documentElement.getAttribute("data-theme"),
      mode: document.documentElement.getAttribute("data-mode"),
      density: document.documentElement.getAttribute("data-density"),
      controlHeight: style("#theme-fixture-input").height,
      shellBackground: getComputedStyle(document.body).backgroundColor,
      shellForeground: getComputedStyle(document.body).color,
      buttonBackground: style("#theme-fixture-button").backgroundColor,
      buttonForeground: style("#theme-fixture-button").color,
      inputBackground: style("#theme-fixture-input").backgroundColor,
      inputBorder: style("#theme-fixture-input").borderTopColor,
      cardBackground: style("#theme-fixture-card").backgroundColor,
      cardBorder: style("#theme-fixture-card").borderTopColor,
      injectedThemeStyleCount: document.querySelectorAll("style#commerce-theme-vars").length,
    };
  });
}

test.describe("Generated theme token runtime contract", () => {
  test("server cookies respect the deployment pin, mode and density on reload without style injection", async ({
    page,
  }) => {
    await setThemeCookies(page, "minimal-mono", "light");
    const response = await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    expect(await response?.text()).toMatch(new RegExp(`<html[^>]+data-theme="${defaultPreset}"`));

    const minimalLight = await readTokenStyles(page);
    expect(minimalLight).toMatchObject({
      theme: defaultPreset,
      mode: "light",
      density: "comfortable",
    });
    expect(minimalLight.injectedThemeStyleCount).toBe(0);
    expect(minimalLight.shellBackground).toBe("rgb(255, 255, 255)");
    expect(minimalLight.controlHeight).toBe("40px");

    await setThemeCookies(page, "minimal-mono", "light", "compact");
    await page.reload({ waitUntil: "domcontentloaded" });
    const minimalCompact = await readTokenStyles(page);
    expect(minimalCompact.density).toBe("compact");
    expect(minimalCompact.controlHeight).toBe("36px");
    expect(minimalCompact.injectedThemeStyleCount).toBe(0);

    await setThemeCookies(page, "warm-editorial", "light");
    await page.reload({ waitUntil: "domcontentloaded" });
    const warmLight = await readTokenStyles(page);
    if (pinned) {
      expect(warmLight).toEqual(minimalLight);
    } else {
      expect(warmLight).toMatchObject({
        theme: "warm-editorial",
        mode: "light",
        density: "comfortable",
      });
      expect(warmLight.injectedThemeStyleCount).toBe(0);
      expect(warmLight.shellBackground).not.toBe(minimalLight.shellBackground);
      expect(warmLight.buttonBackground).not.toBe(minimalLight.buttonBackground);
      expect(warmLight.inputBackground).not.toBe(minimalLight.inputBackground);
      expect(warmLight.inputBorder).not.toBe(minimalLight.inputBorder);
      expect(warmLight.cardBackground).not.toBe(minimalLight.cardBackground);
      expect(warmLight.cardBorder).not.toBe(minimalLight.cardBorder);
    }

    await setThemeCookies(page, "minimal-mono", "dark");
    await page.reload({ waitUntil: "domcontentloaded" });
    const minimalDark = await readTokenStyles(page);
    expect(minimalDark).toMatchObject({
      theme: defaultPreset,
      mode: "dark",
      density: "comfortable",
    });
    expect(minimalDark.injectedThemeStyleCount).toBe(0);
    expect(minimalDark.shellBackground).not.toBe(minimalLight.shellBackground);
    expect(minimalDark.buttonBackground).not.toBe(minimalLight.buttonBackground);

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", defaultPreset);
    await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  });

  test("unknown cookies fall back to the configured preset and valid mode defaults", async ({
    page,
  }) => {
    await setThemeCookies(page, "../../untrusted", "sepia", "oversized");
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });

    await expect(page.locator("html")).toHaveAttribute("data-theme", defaultPreset);
    await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
    await expect(page.locator("html")).toHaveAttribute("data-density", "comfortable");
    await expect(page.locator("style#commerce-theme-vars")).toHaveCount(0);
  });
});

test.describe("Default storefront mode", () => {
  test.use({ colorScheme: "dark" });

  test("no cookie ignores the dark OS preference and defaults to light", async ({ page }) => {
    await page.context().clearCookies();
    await page.goto("/en", { waitUntil: "domcontentloaded" });

    await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(background).toBe("rgb(255, 255, 255)");
  });

  test("an explicit system mode still follows the dark OS preference", async ({ page }) => {
    await page.context().clearCookies();
    await setThemeCookies(page, "minimal-mono", "system");
    await page.goto("/en", { waitUntil: "domcontentloaded" });

    await expect(page.locator("html")).toHaveAttribute("data-mode", "system");
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(background).not.toBe("rgb(255, 255, 255)");
  });
});
