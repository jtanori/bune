import { describe, it, expect, beforeEach } from "vitest";
import { validateThemePack, registerThemePack, type ThemePack } from "../../src/themes/pack-loader";
import { getSlotComponent, clearSlotOverrides } from "../../src/themes/slot-registry";
import { atelierSampleThemePack } from "../../src/themes/packs/atelier-sample";
import { buneRetailThemePack } from "../../src/themes/packs/bune-retail";

describe("Theme Pack Loader & Validator", () => {
  beforeEach(() => {
    clearSlotOverrides();
  });

  it("validates a well-formed ThemePack", () => {
    const result = validateThemePack(atelierSampleThemePack);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("fails validation when name or version is missing", () => {
    const invalidPack = {
      preset: atelierSampleThemePack.preset,
    };
    const result = validateThemePack(invalidPack);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("name"))).toBe(true);
    expect(result.errors.some((e) => e.includes("version"))).toBe(true);
  });

  it("registers theme pack slot overrides successfully", () => {
    registerThemePack(atelierSampleThemePack);
    const heroSlot = getSlotComponent("HeroSection");
    const productCardSlot = getSlotComponent("ProductCard");

    expect(heroSlot).toBeDefined();
    expect(productCardSlot).toBeDefined();
  });

  it("validates bune-retail and registers its hero override", () => {
    const result = validateThemePack(buneRetailThemePack);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(buneRetailThemePack.preset?.id).toBe("bune-retail");

    registerThemePack(buneRetailThemePack);
    expect(getSlotComponent("HeroSection")).toBeDefined();
  });
});
