import type { ComponentType } from "react";
import type { ThemePreset } from "./types";
import type { StorefrontSlotName } from "./types";
import { STOREFRONT_SLOT_NAMES } from "./types";
import { registerSlotOverride } from "./slot-registry";
import { registerThemePreset } from "./presets";

export interface ThemePack {
  name: string;
  version: string;
  description?: string;
  author?: string;
  preset?: ThemePreset;
  slots?: Record<string, ComponentType<any>>;
}

export interface PackValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateThemePack(pack: unknown): PackValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!pack || typeof pack !== "object") {
    return { valid: false, errors: ["ThemePack must be a valid non-null object"], warnings: [] };
  }

  const p = pack as Partial<ThemePack>;

  if (typeof p.name !== "string" || !p.name.trim()) {
    errors.push("ThemePack 'name' is required and must be a non-empty string");
  }

  if (typeof p.version !== "string" || !p.version.trim()) {
    errors.push("ThemePack 'version' is required and must be a non-empty string");
  }

  if (p.preset) {
    if (typeof p.preset.id !== "string" || !p.preset.id.trim()) {
      errors.push("ThemePack preset must have a valid 'id'");
    }
    if (!p.preset.tokens || typeof p.preset.tokens !== "object") {
      errors.push("ThemePack preset must include a valid 'tokens' object");
    }
  }

  if (p.slots) {
    if (typeof p.slots !== "object" || Array.isArray(p.slots)) {
      errors.push("ThemePack 'slots' must be a dictionary object of React components");
    } else {
      for (const [slotName, component] of Object.entries(p.slots)) {
        if (!(STOREFRONT_SLOT_NAMES as readonly string[]).includes(slotName)) {
          errors.push(`Slot '${slotName}' is not a StorefrontSlotName`);
        }
        if (typeof component !== "function" && typeof component !== "object") {
          errors.push(`Slot '${slotName}' must be a valid React component function or object`);
        }
      }
    }
  }

  if (!p.preset && (!p.slots || Object.keys(p.slots).length === 0)) {
    warnings.push("ThemePack does not declare any tokens preset or slot overrides");
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function registerThemePack(pack: ThemePack): void {
  const validation = validateThemePack(pack);
  if (!validation.valid) {
    throw new Error(`Invalid ThemePack '${pack?.name ?? "unknown"}': ${validation.errors.join("; ")}`);
  }

  if (pack.preset) {
    registerThemePreset(pack.preset);
  }

  if (pack.slots) {
    for (const [slotName, component] of Object.entries(pack.slots)) {
      registerSlotOverride(slotName as StorefrontSlotName, component);
    }
  }
}
