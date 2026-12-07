import { describe, it, expect, beforeEach } from "vitest";
import React from "react";
import {
  THEME_PRESETS,
  getThemePreset,
  registerSlotOverride,
  getSlotComponent,
  clearSlotOverrides,
} from "../../src/themes";
import { REQUIRED_THEME_COLOR_TOKENS } from "../../src/themes/types";
import type { HeroSlotProps } from "../../src/themes/slot-contracts";

describe("Theming Engine & Slot Override Registry (Unit)", () => {
  beforeEach(() => {
    clearSlotOverrides();
  });

  it("provides three default presets with complete light and dark semantic colors", () => {
    expect(Object.keys(THEME_PRESETS)).toEqual(["minimal-mono", "warm-editorial", "cyber-modern"]);

    for (const preset of Object.values(THEME_PRESETS)) {
      for (const mode of ["light", "dark"] as const) {
        const colors = preset.tokens.semantic.colors[mode];
        for (const token of REQUIRED_THEME_COLOR_TOKENS) {
          expect(colors[token], `${preset.id} ${mode} ${token}`).toMatch(/^#[\da-f]{6}$/i);
        }
      }
      expect(preset.typography.fontSans.length).toBeGreaterThan(0);
      expect(preset.shape.radiusLg.length).toBeGreaterThan(0);
    }
  });

  it("keeps page composition flags out of presets and uses layout tokens instead", () => {
    for (const preset of Object.values(THEME_PRESETS)) {
      expect(preset).not.toHaveProperty("layout");
      expect(preset.layoutTokens).toHaveProperty("containerWide");
      expect(preset.density.comfortable.controlHeightMd).not.toBe("");
      expect(preset.density.compact.controlHeightMd).not.toBe("");
    }
  });

  it("falls back to minimal-mono when an unknown theme ID is requested", () => {
    expect(getThemePreset("non-existent-theme").id).toBe("minimal-mono");
  });

  it("resolves a default fallback component and replaces it with a registered slot", () => {
    const DefaultHero: React.FC<HeroSlotProps> = ({ title }) =>
      React.createElement("div", null, `Default: ${title ?? ""}`);
    const CustomHero: React.FC<HeroSlotProps> = ({ title }) =>
      React.createElement("section", null, `Custom: ${title ?? ""}`);

    expect(getSlotComponent("HeroSection", DefaultHero)).toBe(DefaultHero);
    registerSlotOverride("HeroSection", CustomHero);
    expect(getSlotComponent("HeroSection", DefaultHero)).toBe(CustomHero);
    clearSlotOverrides("HeroSection");
    expect(getSlotComponent("HeroSection", DefaultHero)).toBe(DefaultHero);
  });
});
