import { describe, it, expect, beforeEach } from "vitest";
import React from "react";
import {
  THEME_PRESETS,
  getThemePreset,
  generateThemeCssVariables,
  registerSlotOverride,
  getSlotComponent,
  clearSlotOverrides,
} from "../../src/themes";

describe("Theming Engine & Slot Override Registry (Unit)", () => {
  beforeEach(() => {
    clearSlotOverrides();
  });

  it("provides all 3 ready-to-use default theme presets with complete light and dark tokens", () => {
    const presetIds = Object.keys(THEME_PRESETS);
    expect(presetIds).toContain("minimal-mono");
    expect(presetIds).toContain("warm-editorial");
    expect(presetIds).toContain("cyber-modern");

    for (const preset of Object.values(THEME_PRESETS)) {
      expect(preset.light.surfacePage).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(preset.dark.surfacePage).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(preset.light.brandPrimary).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(preset.dark.brandPrimary).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(preset.typography.fontSans.length).toBeGreaterThan(0);
      expect(preset.shape.radiusLg.length).toBeGreaterThan(0);
    }
  });

  it("falls back to minimal-mono when an unknown theme ID is requested", () => {
    const fallback = getThemePreset("non-existent-theme");
    expect(fallback.id).toBe("minimal-mono");
  });

  it("generates valid :root and .dark CSS custom properties for any preset", () => {
    const warm = getThemePreset("warm-editorial");
    const css = generateThemeCssVariables(warm);

    expect(css).toContain(":root {");
    expect(css).toContain(".dark {");
    expect(css).toContain(`--surface-page: ${warm.light.surfacePage};`);
    expect(css).toContain(`--brand-primary: ${warm.light.brandPrimary};`);
    expect(css).toContain(`--surface-page: ${warm.dark.surfacePage};`);
    expect(css).toContain(`--radius-lg: ${warm.shape.radiusLg};`);
    expect(css).toContain(`--font-display: ${warm.typography.fontDisplay};`);
  });

  it("resolves default fallback component when no slot override is registered, and swaps when overridden", () => {
    const DefaultHero: React.FC<{ title: string }> = ({ title }) =>
      React.createElement("div", null, `Default: ${title}`);
    const CustomHero: React.FC<{ title: string }> = ({ title }) =>
      React.createElement("section", null, `Custom: ${title}`);

    // Initially returns fallback
    expect(getSlotComponent("HeroSection", DefaultHero)).toBe(DefaultHero);

    // Register override
    registerSlotOverride("HeroSection", CustomHero);
    expect(getSlotComponent("HeroSection", DefaultHero)).toBe(CustomHero);

    // Clear override restores fallback
    clearSlotOverrides("HeroSection");
    expect(getSlotComponent("HeroSection", DefaultHero)).toBe(DefaultHero);
  });
});
