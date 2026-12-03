import { afterEach, describe, expect, it } from "vitest";
import {
  activateThemePacks,
  getActiveThemePreset,
  resetThemeActivationForTests,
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

  it("leaves registries empty when no pack is selected", () => {
    delete process.env.THEME_PACKS;
    resetThemeActivationForTests();

    expect(activateThemePacks()).toEqual([]);
    expect(getSlotComponent("HeroSection")).toBeUndefined();
    expect(getActiveThemePreset()?.id).toBe("minimal-mono");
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
