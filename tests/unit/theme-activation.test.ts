import { afterEach, describe, expect, it } from "vitest";
import {
  activateThemePacks,
  getActiveThemePreset,
  resetThemeActivationForTests,
  resolveStorefrontTheme,
} from "@/themes/activate";
import { clearSlotOverrides, getSlotComponent } from "@/themes/slot-registry";
import { validateThemePack } from "@/themes/pack-loader";

const originalPacks = process.env.THEME_PACKS;

afterEach(() => {
  if (originalPacks === undefined) delete process.env.THEME_PACKS;
  else process.env.THEME_PACKS = originalPacks;
  resetThemeActivationForTests();
  clearSlotOverrides();
});

describe("Unit: theme pack activation", () => {
  it("registers the bundled pack selected by THEME_PACKS", () => {
    process.env.THEME_PACKS = "atelier-sample";
    resetThemeActivationForTests();

    expect(activateThemePacks()).toEqual(["atelier-sample"]);
    expect(getSlotComponent("HeroSection")).toBeDefined();
    expect(getSlotComponent("ProductCard")).toBeDefined();
    expect(getActiveThemePreset()?.id).toBe("atelier-sample");
  });

  it.each([undefined, " ", "bune-retail", "bune-retial", "bune-retail,atelier-sample"])(
    "pins the Bune deployment for %s and preserves mode and density",
    (raw) => {
      if (raw === undefined) delete process.env.THEME_PACKS;
      else process.env.THEME_PACKS = raw;
      resetThemeActivationForTests();
      expect(activateThemePacks()).toEqual(["bune-retail"]);
      expect(getSlotComponent("HeroSection")).toBeDefined();
      const result = resolveStorefrontTheme({
        theme: "warm-editorial",
        mode: "system",
        density: "compact",
      });
      expect(result).toMatchObject({ themeId: "bune-retail", mode: "system", density: "compact" });
      expect(result.availableThemes.map((t) => t.id)).toEqual(["bune-retail"]);
      expect(resolveStorefrontTheme({ theme: "untrusted" }).invalid.theme).toBe(true);
      process.env.THEME_PACKS = "none";
      expect(getActiveThemePreset()?.id).toBe("bune-retail"); // only a restart changes the deployment
    },
  );

  it("leaves registries empty when explicitly turned off", () => {
    process.env.THEME_PACKS = "none";
    resetThemeActivationForTests();

    expect(activateThemePacks()).toEqual([]);
    expect(getSlotComponent("HeroSection")).toBeUndefined();
    expect(getActiveThemePreset()?.id).toBe("minimal-mono");
    expect(resolveStorefrontTheme({ theme: "warm-editorial" }).themeId).toBe("warm-editorial");
    expect(resolveStorefrontTheme({}).availableThemes.length).toBeGreaterThan(1);
  });

  it("rejects slot keys that are not StorefrontSlotName values", () => {
    const result = validateThemePack({
      name: "bad-pack",
      version: "1.0.0",
      slots: { hero: () => null },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("StorefrontSlotName"))).toBe(true);
  });
});
